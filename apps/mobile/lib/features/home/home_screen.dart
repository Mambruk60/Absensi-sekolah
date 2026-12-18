import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/theme/app_colors.dart';
import '../auth/auth_providers.dart';

/// Jadwal hari ini: sesi gerbang + sesi mapel untuk kelas siswa.
final _todaySessionsProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final client = Supabase.instance.client;
  final uid = client.auth.currentUser?.id;
  if (uid == null) return [];

  final members =
      await client.from('class_members').select('class_id').eq('student_id', uid);
  final classIds =
      (members as List).map((m) => m['class_id'] as String).toList();

  final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
  final base = client
      .from('attendance_sessions')
      .select('id, label, type, direction, starts_at, ends_at')
      .eq('session_date', today);

  final rows = classIds.isEmpty
      ? await base.eq('type', 'gerbang').order('starts_at')
      : await base
          .or('type.eq.gerbang,class_id.in.(${classIds.join(',')})')
          .order('starts_at');

  return (rows as List).cast<Map<String, dynamic>>();
});

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(myProfileProvider);
    final textTheme = Theme.of(context).textTheme;
    final name = profile.value?['full_name'] as String? ?? 'Siswa';
    final today = ref.watch(_todaySessionsProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text('Halo, $name 👋', style: textTheme.titleMedium),
        actions: [
          IconButton(
            onPressed: () {
              ref.invalidate(myProfileProvider);
              ref.invalidate(_todaySessionsProvider);
            },
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(myProfileProvider);
          ref.invalidate(_todaySessionsProvider);
          await ref.read(_todaySessionsProvider.future);
        },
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
                  const Text(
                    'Siap absen hari ini?',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Scan QR di gerbang atau kelas, lalu ambil selfie.',
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.8),
                      fontSize: 13,
                    ),
                  ),
                  const SizedBox(height: 20),
                  FilledButton.icon(
                    onPressed: () => context.push('/scan'),
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: AppColors.primary,
                    ),
                    icon: const Icon(Icons.qr_code_scanner),
                    label: const Text('Absen Sekarang'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),
            Text('Jadwal Hari Ini',
                style:
                    textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            today.when(
              loading: () => const Padding(
                padding: EdgeInsets.all(16),
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (e, _) => Text('Gagal memuat jadwal: $e',
                  style: const TextStyle(color: AppColors.textSecondary)),
              data: (rows) => rows.isEmpty
                  ? Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Text(
                          'Tidak ada jadwal hari ini',
                          style: TextStyle(color: AppColors.textSecondary),
                        ),
                      ),
                    )
                  : Column(
                      children: [
                        for (final row in rows)
                          _SessionTile(row: row),
                      ],
                    ),
            ),
            const SizedBox(height: 20),
            Text('Pintasan',
                style:
                    textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _ShortcutCard(
                    icon: Icons.history,
                    label: 'Riwayat',
                    color: AppColors.hadir,
                    onTap: () => context.go('/riwayat'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _ShortcutCard(
                    icon: Icons.event_note,
                    label: 'Ajukan Izin',
                    color: AppColors.izin,
                    onTap: () => context.go('/izin'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _SessionTile extends StatelessWidget {
  const _SessionTile({required this.row});

  final Map<String, dynamic> row;

  @override
  Widget build(BuildContext context) {
    final isGate = row['type'] == 'gerbang';
    final starts = DateTime.tryParse(row['starts_at'] as String? ?? '')?.toLocal();
    final ends = DateTime.tryParse(row['ends_at'] as String? ?? '')?.toLocal();
    final timeFmt = DateFormat('HH:mm');
    final color = isGate ? AppColors.primary : AppColors.sakit;

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        leading: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: color.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Icon(
            isGate ? Icons.door_front_door_outlined : Icons.menu_book_outlined,
            color: color,
          ),
        ),
        title: Text(row['label'] as String? ?? 'Sesi',
            style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text(
          starts == null || ends == null
              ? '-'
              : '${timeFmt.format(starts)} - ${timeFmt.format(ends)}',
          style: const TextStyle(color: AppColors.textSecondary, fontSize: 12),
        ),
        trailing: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          decoration: BoxDecoration(
            color: color.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(99),
          ),
          child: Text(
            isGate ? 'Gerbang' : 'Mapel',
            style: TextStyle(
                color: color, fontSize: 11, fontWeight: FontWeight.w700),
          ),
        ),
      ),
    );
  }
}

class _ShortcutCard extends StatelessWidget {
  const _ShortcutCard({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: color),
              ),
              const SizedBox(height: 12),
              Text(label,
                  style: const TextStyle(fontWeight: FontWeight.w600)),
            ],
          ),
        ),
      ),
    );
  }
}
