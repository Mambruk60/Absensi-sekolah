import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/utils/school_time.dart';
import '../../core/utils/session_utils.dart';
import '../auth/auth_providers.dart';
import 'teacher_repository.dart';

final teacherRepositoryProvider = Provider<TeacherRepository>((ref) {
  return TeacherRepository();
});

/// Kelas yang diampu guru di semester aktif (dari `schedules.teacher_id`).
final taughtClassIdsProvider = FutureProvider.autoDispose<Set<String>>((
  ref,
) async {
  final uid = await ref.watch(authUidProvider.future);
  if (uid == null) return const {};
  final client = Supabase.instance.client;
  final semester = await client
      .from('semesters')
      .select('id')
      .eq('is_active', true)
      .maybeSingle();
  if (semester == null) return const {};
  final rows = await client
      .from('schedules')
      .select('class_id')
      .eq('semester_id', semester['id'] as String)
      .eq('teacher_id', uid);
  return (rows as List)
      .map((r) => (r as Map)['class_id'] as String?)
      .whereType<String>()
      .toSet();
});

/// Sesi mapel hari ini yang relevan untuk guru yang login.
final teacherTodaySessionsProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
      final uid = await ref.watch(authUidProvider.future);
      if (uid == null) return [];
      final taught = await ref.watch(taughtClassIdsProvider.future);
      final client = Supabase.instance.client;
      final today = SchoolTime.todayKey();

      // Pastikan sesi harian (gerbang & mapel) sudah dibuat dari jadwal.
      try {
        await client.rpc('ensure_sessions_for_date', params: {'p_date': today});
      } catch (_) {
        // Tetap coba muat sesi yang sudah ada; kegagalan query akan dilaporkan.
      }

      final rows = await client
          .from('attendance_sessions')
          .select(
            'id, label, type, class_id, class_ids, teacher_id, session_date, starts_at, ends_at, is_active, classes(name), subjects(name)',
          )
          .eq('session_date', today)
          .eq('type', 'mapel')
          .order('starts_at', ascending: true);

      return (rows as List)
          .map((r) => (r as Map).cast<String, dynamic>())
          .where((s) => isSessionRelevantToTeacher(s, uid, taught))
          .toList();
    });

class TeacherSessionDetailData {
  const TeacherSessionDetailData({
    required this.session,
    required this.members,
    required this.records,
    required this.allowed,
  });

  final Map<String, dynamic> session;
  final List<Map<String, dynamic>> members;
  final Map<String, Map<String, dynamic>> records;
  final bool allowed;
}

/// Detail satu sesi: daftar anggota kelas + catatan kehadiran.
final teacherSessionDetailProvider = FutureProvider.autoDispose
    .family<TeacherSessionDetailData, String>((ref, sessionId) async {
      final uid = await ref.watch(authUidProvider.future);
      if (uid == null) {
        throw Exception('Sesi login tidak ditemukan. Silakan login ulang.');
      }
      final taught = await ref.watch(taughtClassIdsProvider.future);
      final client = Supabase.instance.client;

      final session = await client
          .from('attendance_sessions')
          .select(
            'id, label, type, class_id, class_ids, teacher_id, session_date, starts_at, ends_at, is_active, classes(name), subjects(name)',
          )
          .eq('id', sessionId)
          .maybeSingle();
      if (session == null) throw Exception('Sesi tidak ditemukan.');

      final allowed =
          session['type'] == 'mapel' &&
          isSessionRelevantToTeacher(session, uid, taught);
      if (!allowed) {
        return TeacherSessionDetailData(
          session: session,
          members: const [],
          records: const {},
          allowed: false,
        );
      }

      final classIds = sessionClassIdsOf(session);
      final membersById = <String, Map<String, dynamic>>{};
      if (classIds.isNotEmpty) {
        final memberRows = await client
            .from('class_members')
            .select('student_id, profiles(full_name, nis)')
            .inFilter('class_id', classIds);
        for (final r in memberRows as List) {
          final row = (r as Map).cast<String, dynamic>();
          final sid = row['student_id'] as String?;
          if (sid == null) continue;
          final profile =
              (row['profiles'] as Map?)?.cast<String, dynamic>() ?? const {};
          membersById[sid] = {
            'id': sid,
            'full_name': profile['full_name'] as String? ?? 'Siswa',
            'nis': profile['nis'] as String?,
          };
        }
      }
      final members = membersById.values.toList()
        ..sort(
          (a, b) => (a['full_name'] as String).toLowerCase().compareTo(
            (b['full_name'] as String).toLowerCase(),
          ),
        );

      final recordRows = await client
          .from('attendance_records')
          .select('id, student_id, status, method, checked_at, notes')
          .eq('session_id', sessionId);
      final records = <String, Map<String, dynamic>>{};
      for (final r in recordRows as List) {
        final row = (r as Map).cast<String, dynamic>();
        final sid = row['student_id'] as String?;
        if (sid != null) records[sid] = row;
      }

      return TeacherSessionDetailData(
        session: (session as Map).cast<String, dynamic>(),
        members: members,
        records: records,
        allowed: true,
      );
    });

/// ID siswa yang duduk di kelas yang diampu guru di semester aktif.
final taughtStudentIdsProvider = FutureProvider.autoDispose<Set<String>>((
  ref,
) async {
  final classIds = await ref.watch(taughtClassIdsProvider.future);
  if (classIds.isEmpty) return const {};
  final client = Supabase.instance.client;
  final ids = classIds.toList();
  final students = <String>{};
  for (var i = 0; i < ids.length; i += 100) {
    final chunk = ids.sublist(i, i + 100 > ids.length ? ids.length : i + 100);
    final rows = await client
        .from('class_members')
        .select('student_id')
        .inFilter('class_id', chunk);
    for (final r in rows as List) {
      final sid = (r as Map)['student_id'] as String?;
      if (sid != null) students.add(sid);
    }
  }
  return students;
});

/// Pengajuan izin/sakit dari siswa kelas yang diampu guru.
/// [statusFilter]: 'all' | 'pending' | 'approved' | 'rejected'.
final teacherLeavesProvider = FutureProvider.autoDispose
    .family<List<Map<String, dynamic>>, String>((ref, statusFilter) async {
      final studentIds = await ref.watch(taughtStudentIdsProvider.future);
      if (studentIds.isEmpty) return [];
      final client = Supabase.instance.client;
      final ids = studentIds.toList();
      final results = <Map<String, dynamic>>[];

      for (var i = 0; i < ids.length; i += 100) {
        final chunk = ids.sublist(
          i,
          i + 100 > ids.length ? ids.length : i + 100,
        );
        final base = client
            .from('leave_requests')
            .select(
              'id, student_id, type, start_date, end_date, reason, attachment_path, status, created_at, reviewed_at, profiles!leave_requests_student_id_fkey(full_name, nis)',
            )
            .inFilter('student_id', chunk);
        final filtered = statusFilter == 'all'
            ? base
            : base.eq('status', statusFilter);
        final rows = await filtered.order('created_at', ascending: false);
        results.addAll(
          (rows as List).map((r) => (r as Map).cast<String, dynamic>()),
        );
      }

      results.sort(
        (a, b) => (b['created_at'] as String? ?? '').compareTo(
          a['created_at'] as String? ?? '',
        ),
      );
      return results.take(100).toList();
    });
