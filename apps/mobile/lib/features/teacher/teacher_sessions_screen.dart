import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/app_colors.dart';
import '../../core/utils/school_time.dart';
import '../../core/utils/session_utils.dart';
import '../auth/auth_providers.dart';
import 'teacher_providers.dart';

class TeacherSessionsScreen extends ConsumerWidget {
  const TeacherSessionsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(myProfileProvider);
    final sessions = ref.watch(teacherTodaySessionsProvider);
    final taught = ref.watch(taughtClassIdsProvider);
    final name = profile.value?['full_name'] as String? ?? 'Guru';
    final textTheme = Theme.of(context).textTheme;
    final todayLabel = SchoolTime.format(DateTime.now(), 'EEEE, d MMMM yyyy');

    Future<void> refresh() async {
      ref.invalidate(taughtClassIdsProvider);
      ref.invalidate(teacherTodaySessionsProvider);
      await ref.read(teacherTodaySessionsProvider.future);
    }

    return Scaffold(
      appBar: AppBar(
        title: Text('Absen Siswa', style: textTheme.titleMedium),
        actions: [
          IconButton(
            onPressed: () {
              ref.invalidate(taughtClassIdsProvider);
              ref.invalidate(teacherTodaySessionsProvider);
            },
            icon: const Icon(Icons.refresh),
            tooltip: 'Muat ulang',
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: refresh,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
          children: [
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [AppColors.primary, AppColors.primaryDark],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(24),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Halo, $name 👋',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Pilih sesi kelas hari ini untuk menandai kehadiran siswa.',
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.85),
                      fontSize: 13,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Icon(
                        Icons.calendar_today_outlined,
                        size: 16,
                        color: Colors.white.withValues(alpha: 0.9),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          todayLabel,
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.9),
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),
            Text(
              'Sesi Hari Ini',
              style: textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 12),
            sessions.when(
              loading: () => const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (e, _) => Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        'Gagal memuat sesi hari ini',
                        style: TextStyle(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        '$e',
                        style: const TextStyle(
                          color: AppColors.textSecondary,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        onPressed: () {
                          ref.invalidate(taughtClassIdsProvider);
                          ref.invalidate(teacherTodaySessionsProvider);
                        },
                        icon: const Icon(Icons.refresh),
                        label: const Text('Coba Lagi'),
                      ),
                    ],
                  ),
                ),
              ),
              data: (rows) {
                if (rows.isEmpty) {
                  final noSchedule =
                      taught.hasValue && (taught.value?.isEmpty ?? false);
                  return _EmptySessionsCard(
                    noSchedule: noSchedule,
                    todayLabel: todayLabel,
                  );
                }
                return Column(
                  children: [
                    for (final row in rows) _TeacherSessionTile(row: row),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _EmptySessionsCard extends StatelessWidget {
  const _EmptySessionsCard({
    required this.noSchedule,
    required this.todayLabel,
  });

  final bool noSchedule;
  final String todayLabel;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.10),
                shape: BoxShape.circle,
              ),
              child: Icon(
                noSchedule ? Icons.event_busy_outlined : Icons.event_available,
                color: AppColors.primary,
              ),
            ),
            const SizedBox(height: 12),
            Text(
              noSchedule
                  ? 'Belum ada jadwal mengajar'
                  : 'Tidak ada sesi kelas hari ini',
              textAlign: TextAlign.center,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 6),
            Text(
              noSchedule
                  ? 'Kamu belum punya jadwal di semester aktif. Minta admin menyusun jadwal pelajaran di webapp.'
                  : 'Tidak ada sesi mapel untuk kelas yang kamu ampu pada $todayLabel.',
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: AppColors.textSecondary,
                fontSize: 13,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TeacherSessionTile extends StatelessWidget {
  const _TeacherSessionTile({required this.row});

  final Map<String, dynamic> row;

  @override
  Widget build(BuildContext context) {
    final phase = sessionPhaseOf(row);
    final phaseColor = switch (phase) {
      SessionPhase.berlangsung => AppColors.hadir,
      SessionPhase.belum => AppColors.terlambat,
      SessionPhase.selesai || SessionPhase.ditutup => AppColors.textSecondary,
    };
    final starts = DateTime.tryParse(row['starts_at'] as String? ?? '');
    final ends = DateTime.tryParse(row['ends_at'] as String? ?? '');
    final timeLabel = starts == null || ends == null
        ? '-'
        : '${SchoolTime.timeOf(starts)} - ${SchoolTime.timeOf(ends)}';
    final subject =
        ((row['subjects'] as Map?)?.cast<String, dynamic>() ?? const {})['name']
            as String?;
    final classIds = sessionClassIdsOf(row);
    final metaParts = <String>[
      timeLabel,
      if (subject != null && subject.isNotEmpty) subject,
      if (classIds.length > 1) 'Gabungan ${classIds.length} kelas',
    ];

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () => context.push('/guru/sesi/${row['id']}'),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(
                  Icons.menu_book_outlined,
                  color: AppColors.primary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      row['label'] as String? ?? 'Sesi Mapel',
                      style: const TextStyle(fontWeight: FontWeight.w600),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      metaParts.join(' • '),
                      style: const TextStyle(
                        color: AppColors.textSecondary,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: phaseColor.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(
                      sessionPhaseLabel(phase),
                      style: TextStyle(
                        color: phaseColor,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Icon(
                    Icons.chevron_right,
                    color: AppColors.textSecondary,
                    size: 20,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
