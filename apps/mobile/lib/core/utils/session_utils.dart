/// Semua kelas pada sesi (array `class_ids`, atau fallback `class_id`).
List<String> sessionClassIdsOf(Map<String, dynamic>? row) {
  if (row == null) return const [];
  final ids = row['class_ids'];
  if (ids is List && ids.isNotEmpty) {
    return ids.whereType<String>().toList();
  }
  final single = row['class_id'];
  if (single is String && single.isNotEmpty) return [single];
  return const [];
}

/// Sesi relevan untuk guru: dia guru pengampu sesi, atau kelas sesi
/// termasuk kelas yang dia ampu di semester aktif.
bool isSessionRelevantToTeacher(
  Map<String, dynamic> session,
  String teacherId,
  Set<String> taughtClassIds,
) {
  if (session['teacher_id'] == teacherId) return true;
  return sessionClassIdsOf(session).any(taughtClassIds.contains);
}

enum SessionPhase { belum, berlangsung, selesai, ditutup }

SessionPhase sessionPhaseOf(Map<String, dynamic> session, {DateTime? now}) {
  if (session['is_active'] == false) return SessionPhase.ditutup;
  final current = (now ?? DateTime.now()).toUtc();
  final starts = DateTime.tryParse(session['starts_at'] as String? ?? '');
  final ends = DateTime.tryParse(session['ends_at'] as String? ?? '');
  if (starts != null && current.isBefore(starts)) return SessionPhase.belum;
  if (ends != null && current.isAfter(ends)) return SessionPhase.selesai;
  return SessionPhase.berlangsung;
}

String sessionPhaseLabel(SessionPhase phase) => switch (phase) {
  SessionPhase.belum => 'Belum mulai',
  SessionPhase.berlangsung => 'Berlangsung',
  SessionPhase.selesai => 'Selesai',
  SessionPhase.ditutup => 'Ditutup',
};

const attendanceStatuses = ['hadir', 'terlambat', 'izin', 'sakit', 'alfa'];

String attendanceStatusLabel(String status) => switch (status) {
  'hadir' => 'Hadir',
  'terlambat' => 'Terlambat',
  'izin' => 'Izin',
  'sakit' => 'Sakit',
  'alfa' => 'Alfa',
  _ => status,
};
