import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/theme/app_colors.dart';
import '../../core/utils/school_time.dart';
import '../../core/widgets/status_badge.dart';
import '../auth/auth_providers.dart';

final _historyProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final uid = await ref.watch(authUidProvider.future);
  if (uid == null) return [];
  final client = Supabase.instance.client;
  final rows = await client
      .from('attendance_records')
      .select(
          'id, status, method, checked_at, attendance_sessions(label, type, session_date)')
      .eq('student_id', uid)
      .order('checked_at', ascending: false)
      .limit(100);
  return (rows as List).cast<Map<String, dynamic>>();
});

class HistoryScreen extends ConsumerWidget {
  const HistoryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final history = ref.watch(_historyProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Riwayat Absensi')),
      body: history.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Gagal memuat riwayat: $e')),
        data: (rows) {
          if (rows.isEmpty) {
            return const Center(
              child: Text('Belum ada riwayat absensi',
                  style: TextStyle(color: AppColors.textSecondary)),
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.refresh(_historyProvider.future),
            child: ListView.separated(
              padding: const EdgeInsets.all(20),
              itemCount: rows.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (context, index) {
                final row = rows[index];
                final session =
                    (row['attendance_sessions'] as Map?)?.cast<String, dynamic>() ??
                        const {};
                final status = row['status'] as String? ?? 'alfa';
                final checkedAt =
                    DateTime.tryParse(row['checked_at'] as String? ?? '');
                final color = AppColors.status(status);

                return Card(
                  child: ListTile(
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(20)),
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: color.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(
                        switch (session['type']) {
                          'gerbang' => Icons.door_front_door_outlined,
                          'mapel' => Icons.menu_book_outlined,
                          _ => Icons.fact_check_outlined,
                        },
                        color: color,
                      ),
                    ),
                    title: Text(
                      session['label'] as String? ?? 'Absensi',
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                    subtitle: Text(
                      checkedAt == null
                          ? '-'
                          : SchoolTime.format(
                              checkedAt, 'EEE, d MMM yyyy • HH:mm'),
                      style: const TextStyle(
                          color: AppColors.textSecondary, fontSize: 12),
                    ),
                    trailing: StatusBadge(status: status),
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}
