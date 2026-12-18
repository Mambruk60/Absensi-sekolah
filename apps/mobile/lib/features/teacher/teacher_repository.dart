import 'package:supabase_flutter/supabase_flutter.dart';

class TeacherActionException implements Exception {
  const TeacherActionException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// Aksi guru terhadap kehadiran siswa & pengajuan izin.
/// Memakai jalur RLS staf yang sudah ada (method manual, marked_by diri).
class TeacherRepository {
  SupabaseClient get _client => Supabase.instance.client;

  Future<void> markStudent({
    required String sessionId,
    required String studentId,
    required String status,
    String? recordId,
  }) async {
    final uid = _client.auth.currentUser?.id;
    if (uid == null) {
      throw const TeacherActionException(
        'Sesi login tidak ditemukan. Silakan login ulang.',
      );
    }
    try {
      if (recordId == null) {
        await _client.from('attendance_records').insert({
          'session_id': sessionId,
          'student_id': studentId,
          'status': status,
          'method': 'manual',
          'marked_by': uid,
          'notes': 'Dicatat manual oleh guru melalui APK',
        });
      } else {
        final updated = await _client
            .from('attendance_records')
            .update({'status': status, 'notes': 'Diubah oleh guru melalui APK'})
            .eq('id', recordId)
            .select('id');
        if (updated.isEmpty) {
          throw const TeacherActionException(
            'Perubahan tidak tersimpan. Hanya staf sekolah yang berhak.',
          );
        }
      }
    } on PostgrestException catch (e) {
      if (e.code == '23505') {
        throw const TeacherActionException(
          'Siswa ini sudah punya catatan di sesi ini. Muat ulang daftar.',
        );
      }
      throw TeacherActionException(e.message);
    }
  }

  Future<int> bulkMark({
    required String sessionId,
    required List<String> studentIds,
    required String status,
  }) async {
    final uid = _client.auth.currentUser?.id;
    if (uid == null) {
      throw const TeacherActionException(
        'Sesi login tidak ditemukan. Silakan login ulang.',
      );
    }
    if (studentIds.isEmpty) return 0;
    final rows = [
      for (final id in studentIds)
        {
          'session_id': sessionId,
          'student_id': id,
          'status': status,
          'method': 'manual',
          'marked_by': uid,
          'notes': 'Ditandai massal oleh guru melalui APK',
        },
    ];
    try {
      await _client
          .from('attendance_records')
          .upsert(
            rows,
            onConflict: 'session_id,student_id',
            ignoreDuplicates: true,
          );
      return rows.length;
    } on PostgrestException catch (e) {
      throw TeacherActionException(e.message);
    }
  }

  Future<void> reviewLeave({
    required String leaveId,
    required bool approve,
  }) async {
    final uid = _client.auth.currentUser?.id;
    if (uid == null) {
      throw const TeacherActionException(
        'Sesi login tidak ditemukan. Silakan login ulang.',
      );
    }
    try {
      final updated = await _client
          .from('leave_requests')
          .update({
            'status': approve ? 'approved' : 'rejected',
            'reviewed_by': uid,
            'reviewed_at': DateTime.now().toUtc().toIso8601String(),
          })
          .eq('id', leaveId)
          .eq('status', 'pending')
          .select('id');
      if (updated.isEmpty) {
        throw const TeacherActionException(
          'Pengajuan ini sudah diputuskan (mungkin oleh staf lain). Memuat ulang...',
        );
      }
    } on PostgrestException catch (e) {
      throw TeacherActionException(e.message);
    }
  }
}
