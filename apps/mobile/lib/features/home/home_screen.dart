import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/theme/app_colors.dart';
import '../../core/utils/school_time.dart';
import '../auth/auth_providers.dart';

/// Jadwal hari ini: sesi gerbang + sesi mapel untuk kelas siswa.
final _todaySessionsProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final uid = await ref.watch(authUidProvider.future);
  if (uid == null) return [];
  final client = Supabase.instance.client;

  final members =
      await client.from('class_members').select('class_id').eq('student_id', uid);
  final classIds =
      (members as List).map((m) => m['class_id'] as String).toList();

  final today = SchoolTime.todayKey();

  // Dua query kanonis (tanpa filter .or() rakitan manual), lalu gabung.
  final gateRows = await client
      .from('attendance_sessions')
      .select('id, label, type, direction, starts_at, ends_at')
      .eq('session_date', today)
      .eq('type', 'gerbang')
      .order('starts_at');

  final all = <Map<String, dynamic>>[
    ...(gateRows as List).cast<Map<String, dynamic>>(),
  ];

  if (classIds.isNotEmpty) {
    const selectFields = 'id, label, type, direction, starts_at, ends_at';
    final classRows = await client
        .from('attendance_sessions')
        .select(selectFields)
        .eq('session_date', today)
        .eq('type', 'mapel')
        .inFilter('class_id', classIds)
        .order('starts_at');
    // Sesi gabungan: siswa anggota kelas mana pun di class_ids.
    final combinedRows = await client
        .from('attendance_sessions')
        .select(selectFields)
        .eq('session_date', today)
        .eq('type', 'mapel')
        .overlaps('class_ids', classIds)
        .order('starts_at');
    final byId = <String, Map<String, dynamic>>{};
    for (final r in [
      ...(classRows as List),
      ...(combinedRows as List),
    ]) {
      final row = r as Map<String, dynamic>;
      byId[row['id'] as String] = row;
    }
    all.addAll(byId.values);
  }

  all.sort((a, b) =>
      (a['starts_at'] as String? ?? '').compareTo(b['starts_at'] as String? ?? ''));
  return all;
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
    final starts = DateTime.tryParse(row['starts_at'] as String? ?? '');
    final ends = DateTime.tryParse(row['ends_at'] as String? ?? '');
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
              : '${SchoolTime.timeOf(starts)} - ${SchoolTime.timeOf(ends)}',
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
