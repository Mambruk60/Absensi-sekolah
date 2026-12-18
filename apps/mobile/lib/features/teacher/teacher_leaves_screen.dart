import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/theme/app_colors.dart';
import '../../core/utils/school_time.dart';
import '../../core/widgets/status_badge.dart';
import 'teacher_providers.dart';
import 'teacher_repository.dart';

const _leaveFilters = [
  ('pending', 'Menunggu'),
  ('approved', 'Disetujui'),
  ('rejected', 'Ditolak'),
  ('all', 'Semua'),
];

class TeacherLeavesScreen extends ConsumerStatefulWidget {
  const TeacherLeavesScreen({super.key});

  @override
  ConsumerState<TeacherLeavesScreen> createState() =>
      _TeacherLeavesScreenState();
}

class _TeacherLeavesScreenState extends ConsumerState<TeacherLeavesScreen> {
  String _filter = 'pending';
  String? _busyId;
  String? _message;
  final _dateFormat = DateFormat('d MMM yyyy', 'id_ID');

  Future<void> _review(
    Map<String, dynamic> row, {
    required bool approve,
  }) async {
    if (_busyId != null) return;
    setState(() {
      _busyId = row['id'] as String;
      _message = null;
    });
    try {
      await ref
          .read(teacherRepositoryProvider)
          .reviewLeave(leaveId: row['id'] as String, approve: approve);
      if (!mounted) return;
      ref.invalidate(teacherLeavesProvider(_filter));
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(approve ? 'Pengajuan disetujui' : 'Pengajuan ditolak'),
        ),
      );
    } on TeacherActionException catch (e) {
      if (!mounted) return;
      setState(() => _message = e.message);
      ref.invalidate(teacherLeavesProvider(_filter));
    } catch (_) {
      if (!mounted) return;
      setState(
        () => _message =
            'Gagal memproses pengajuan. Periksa koneksi lalu coba lagi.',
      );
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _confirmReject(Map<String, dynamic> row) async {
    final profile =
        (row['profiles'] as Map?)?.cast<String, dynamic>() ?? const {};
    final name = profile['full_name'] as String? ?? 'siswa';
    final type = row['type'] == 'sakit' ? 'sakit' : 'izin';
    final range = _formatRange(row);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Tolak pengajuan?'),
        content: Text('Pengajuan $type $name ($range) akan ditolak.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Batal'),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: TextButton.styleFrom(
              foregroundColor: AppColors.alfa,
              textStyle: const TextStyle(fontWeight: FontWeight.w700),
            ),
            child: const Text('Ya, tolak'),
          ),
        ],
      ),
    );
    if (ok == true && mounted) await _review(row, approve: false);
  }

  String _formatRange(Map<String, dynamic> row) {
    final start = DateTime.tryParse(row['start_date'] as String? ?? '');
    final end = DateTime.tryParse(row['end_date'] as String? ?? '');
    if (start == null || end == null) return '-';
    if (start == end) return _dateFormat.format(start);
    return '${_dateFormat.format(start)} - ${_dateFormat.format(end)}';
  }

  @override
  Widget build(BuildContext context) {
    final leaves = ref.watch(teacherLeavesProvider(_filter));
    final taught = ref.watch(taughtClassIdsProvider);
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Izin & Sakit'),
        actions: [
          IconButton(
            onPressed: () {
              ref.invalidate(taughtClassIdsProvider);
              ref.invalidate(teacherLeavesProvider(_filter));
            },
            icon: const Icon(Icons.refresh),
            tooltip: 'Muat ulang',
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(taughtClassIdsProvider);
          ref.invalidate(teacherLeavesProvider(_filter));
          await ref.read(teacherLeavesProvider(_filter).future);
        },
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
          children: [
            Text(
              'Pengajuan Izin Kelas yang Diampu',
              style: textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 4),
            const Text(
              'Tinjau pengajuan izin atau sakit dari siswa di kelas yang kamu ampu.',
              style: TextStyle(color: AppColors.textSecondary, fontSize: 13),
            ),
            const SizedBox(height: 12),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final (value, label) in _leaveFilters)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(label),
                        selected: _filter == value,
                        onSelected: (_) {
                          if (_filter != value) {
                            setState(() {
                              _filter = value;
                              _message = null;
                            });
                          }
                        },
                      ),
                    ),
                ],
              ),
            ),
            if (_message != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.alfa.withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.error_outline,
                      color: AppColors.alfa,
                      size: 20,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _message!,
                        style: const TextStyle(
                          color: AppColors.alfa,
                          fontSize: 13,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            leaves.when(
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
                        'Gagal memuat pengajuan',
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
                        onPressed: () =>
                            ref.invalidate(teacherLeavesProvider(_filter)),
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
                  return _EmptyLeavesCard(noSchedule: noSchedule);
                }
                return Column(
                  children: [
                    for (final row in rows)
                      _LeaveCard(
                        row: row,
                        dateRange: _formatRange(row),
                        busy: _busyId != null,
                        onApprove: () => _review(row, approve: true),
                        onReject: () => _confirmReject(row),
                      ),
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

class _EmptyLeavesCard extends StatelessWidget {
  const _EmptyLeavesCard({required this.noSchedule});

  final bool noSchedule;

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
                color: AppColors.izin.withValues(alpha: 0.10),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.event_note_outlined,
                color: AppColors.izin,
              ),
            ),
            const SizedBox(height: 12),
            Text(
              noSchedule ? 'Belum ada jadwal mengajar' : 'Tidak ada pengajuan',
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 6),
            Text(
              noSchedule
                  ? 'Kamu belum punya jadwal di semester aktif. Pengajuan izin kelas yang kamu ampu akan muncul di sini.'
                  : 'Pengajuan izin/sakit siswa di kelas yang kamu ampu akan muncul di sini.',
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

class _LeaveCard extends StatelessWidget {
  const _LeaveCard({
    required this.row,
    required this.dateRange,
    required this.busy,
    required this.onApprove,
    required this.onReject,
  });

  final Map<String, dynamic> row;
  final String dateRange;
  final bool busy;
  final VoidCallback onApprove;
  final VoidCallback onReject;

  @override
  Widget build(BuildContext context) {
    final profile =
        (row['profiles'] as Map?)?.cast<String, dynamic>() ?? const {};
    final name = profile['full_name'] as String? ?? 'Siswa';
    final nis = profile['nis'] as String?;
    final status = row['status'] as String? ?? 'pending';
    final isSakit = row['type'] == 'sakit';
    final typeLabel = isSakit ? 'Sakit' : 'Izin';
    final typeColor = isSakit ? AppColors.sakit : AppColors.izin;
    final reason = row['reason'] as String?;
    final attachment = row['attachment_path'] as String?;
    final createdAt = DateTime.tryParse(row['created_at'] as String? ?? '');

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: typeColor.withValues(alpha: 0.10),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    isSakit ? Icons.sick_outlined : Icons.event_busy,
                    color: typeColor,
                    size: 20,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Text(
                              name,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          StatusBadge(status: status),
                        ],
                      ),
                      if (nis != null && nis.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Text(
                            'NIS $nis',
                            style: const TextStyle(
                              color: AppColors.textSecondary,
                              fontSize: 11,
                            ),
                          ),
                        ),
                      const SizedBox(height: 4),
                      Text(
                        '$typeLabel • $dateRange',
                        style: const TextStyle(
                          color: AppColors.textSecondary,
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (reason != null && reason.trim().isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(reason.trim(), style: const TextStyle(fontSize: 13)),
            ],
            if (createdAt != null) ...[
              const SizedBox(height: 6),
              Text(
                'Diajukan ${SchoolTime.format(createdAt, 'd MMM yyyy • HH:mm')}',
                style: const TextStyle(
                  color: AppColors.textSecondary,
                  fontSize: 11,
                ),
              ),
            ],
            if (attachment != null && attachment.isNotEmpty) ...[
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: busy
                      ? null
                      : () => showDialog<void>(
                          context: context,
                          builder: (_) => _AttachmentDialog(path: attachment),
                        ),
                  icon: const Icon(Icons.attach_file, size: 18),
                  label: const Text('Lihat surat'),
                ),
              ),
            ],
            if (status == 'pending') ...[
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: busy ? null : onApprove,
                      style: FilledButton.styleFrom(
                        backgroundColor: AppColors.hadir,
                        minimumSize: const Size.fromHeight(44),
                      ),
                      icon: const Icon(Icons.check, size: 18),
                      label: Text(busy ? 'Memproses...' : 'Setujui'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: busy ? null : onReject,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppColors.alfa,
                        side: const BorderSide(color: AppColors.alfa),
                        minimumSize: const Size.fromHeight(44),
                      ),
                      icon: const Icon(Icons.close, size: 18),
                      label: const Text('Tolak'),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _AttachmentDialog extends StatefulWidget {
  const _AttachmentDialog({required this.path});

  final String path;

  @override
  State<_AttachmentDialog> createState() => _AttachmentDialogState();
}

class _AttachmentDialogState extends State<_AttachmentDialog> {
  late final Future<String> _url;

  @override
  void initState() {
    super.initState();
    _url = Supabase.instance.client.storage
        .from('leave-attachments')
        .createSignedUrl(widget.path, 120);
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 480),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Surat Keterangan',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              FutureBuilder<String>(
                future: _url,
                builder: (context, snapshot) {
                  if (snapshot.connectionState != ConnectionState.done) {
                    return const SizedBox(
                      height: 200,
                      child: Center(child: CircularProgressIndicator()),
                    );
                  }
                  if (snapshot.hasError || snapshot.data == null) {
                    return SizedBox(
                      height: 120,
                      child: Center(
                        child: Text(
                          'Gagal membuka lampiran: ${snapshot.error ?? 'tidak diketahui'}',
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: AppColors.textSecondary,
                            fontSize: 13,
                          ),
                        ),
                      ),
                    );
                  }
                  return ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxHeight: 420),
                      child: Image.network(
                        snapshot.data!,
                        fit: BoxFit.contain,
                        width: double.infinity,
                        loadingBuilder: (context, child, progress) {
                          if (progress == null) return child;
                          return const SizedBox(
                            height: 200,
                            child: Center(child: CircularProgressIndicator()),
                          );
                        },
                        errorBuilder: (context, error, stack) => const SizedBox(
                          height: 120,
                          child: Center(
                            child: Text(
                              'Gambar tidak bisa ditampilkan.',
                              style: TextStyle(
                                color: AppColors.textSecondary,
                                fontSize: 13,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}
