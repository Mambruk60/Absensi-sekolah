import 'package:absensi_sekolah/core/utils/session_utils.dart';
import 'package:absensi_sekolah/features/auth/app_role.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('AppRole.fromProfile', () {
    test('memetakan role profil ke enum', () {
      expect(AppRole.fromProfile({'role': 'siswa'}), AppRole.siswa);
      expect(AppRole.fromProfile({'role': 'guru'}), AppRole.guru);
      expect(AppRole.fromProfile({'role': 'admin'}), AppRole.admin);
      expect(AppRole.fromProfile({'role': 'lainnya'}), AppRole.siswa);
    });
  });

  group('sessionClassIdsOf', () {
    test('memakai class_ids bila berisi', () {
      expect(
        sessionClassIdsOf({
          'class_id': 'a',
          'class_ids': ['b', 'c'],
        }),
        ['b', 'c'],
      );
    });

    test('fallback ke class_id untuk data lama', () {
      expect(sessionClassIdsOf({'class_id': 'a', 'class_ids': null}), ['a']);
      expect(sessionClassIdsOf({'class_id': 'a', 'class_ids': []}), ['a']);
      expect(sessionClassIdsOf({'class_id': null, 'class_ids': null}), isEmpty);
      expect(sessionClassIdsOf(null), isEmpty);
    });
  });

  group('isSessionRelevantToTeacher', () {
    final session = {
      'teacher_id': 'g1',
      'class_id': 'c1',
      'class_ids': ['c1', 'c2'],
    };

    test('guru pengampu sesi selalu relevan', () {
      expect(isSessionRelevantToTeacher(session, 'g1', {}), isTrue);
    });

    test('guru yang mengampu salah satu kelas relevan', () {
      expect(isSessionRelevantToTeacher(session, 'g2', {'c2'}), isTrue);
    });

    test('guru di luar kelas sesi tidak relevan', () {
      expect(isSessionRelevantToTeacher(session, 'g2', {'c9'}), isFalse);
    });
  });

  group('sessionPhaseOf', () {
    final now = DateTime.utc(2026, 12, 18, 8);

    Map<String, dynamic> session({
      bool active = true,
      String start = '2026-12-18T07:00:00Z',
      String end = '2026-12-18T09:00:00Z',
    }) => {'is_active': active, 'starts_at': start, 'ends_at': end};

    test('sesi nonaktif dianggap ditutup', () {
      expect(
        sessionPhaseOf(session(active: false), now: now),
        SessionPhase.ditutup,
      );
    });

    test('sebelum jam mulai = belum', () {
      expect(
        sessionPhaseOf(
          session(start: '2026-12-18T08:30:00Z', end: '2026-12-18T10:00:00Z'),
          now: now,
        ),
        SessionPhase.belum,
      );
    });

    test('di dalam jendela = berlangsung', () {
      expect(sessionPhaseOf(session(), now: now), SessionPhase.berlangsung);
    });

    test('setelah jam selesai = selesai', () {
      expect(
        sessionPhaseOf(
          session(start: '2026-12-18T06:00:00Z', end: '2026-12-18T07:00:00Z'),
          now: now,
        ),
        SessionPhase.selesai,
      );
    });
  });

  test('daftar status dan label konsisten', () {
    expect(attendanceStatuses, ['hadir', 'terlambat', 'izin', 'sakit', 'alfa']);
    expect(attendanceStatusLabel('terlambat'), 'Terlambat');
    expect(attendanceStatusLabel('alfa'), 'Alfa');
  });
}
