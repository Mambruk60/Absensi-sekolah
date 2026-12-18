import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/app_colors.dart';
import '../../core/utils/school_time.dart';
import '../../core/utils/session_utils.dart';
import '../../core/widgets/status_badge.dart';
import 'teacher_providers.dart';
import 'teacher_repository.dart';

class TeacherSessionDetailScreen extends ConsumerStatefulWidget {
  const TeacherSessionDetailScreen({super.key, required this.sessionId});

  final String sessionId;

  @override
  ConsumerState<TeacherSessionDetailScreen> createState() =>
      _TeacherSessionDetailScreenState();
}

class _TeacherSessionDetailScreenState
    extends ConsumerState<TeacherSessionDetailScreen> {
  final _search = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _openStatusSheet(
    Map<String, dynamic> student,
    Map<String, dynamic>? record,
  ) async {
    final result = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _StatusSheet(
        sessionId: widget.sessionId,
        student: student,
        record: record,
      ),
    );
    if (result == null || !mounted) return;
    ref.invalidate(teacherSessionDetailProvider(widget.sessionId));
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          'Status ${student['full_name']} disimpan: ${attendanceStatusLabel(result)}',
        ),
      ),
    );
  }

  Future<void> _openBulkSheet(TeacherSessionDetailData detail) async {
    final missing = detail.members
        .where((m) => !detail.records.containsKey(m['id']))
        .toList();
    if (missing.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Semua siswa sudah tercatat.')),
      );
      return;
    }
    final count = await showModalBottomSheet<int>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) =>
          _BulkSheet(sessionId: widget.sessionId, students: missing),
    );
    if (count == null || !mounted) return;
    ref.invalidate(teacherSessionDetailProvider(widget.sessionId));
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('$count kehadiran tersimpan (yang sudah ada dilewati).'),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final detail = ref.watch(teacherSessionDetailProvider(widget.sessionId));
    final title = detail.value?.session['label'] as String? ?? 'Sesi Kelas';

    return Scaffold(
      appBar: AppBar(
        title: Text(title, overflow: TextOverflow.ellipsis),
        actions: [
          IconButton(
            onPressed: () =>
                ref.invalidate(teacherSessionDetailProvider(widget.sessionId)),
            icon: const Icon(Icons.refresh),
            tooltip: 'Muat ulang',
          ),
        ],
      ),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => _DetailError(
          message: '$e',
          onRetry: () =>
              ref.invalidate(teacherSessionDetailProvider(widget.sessionId)),
        ),
        data: (data) {
          if (!data.allowed) {
            return const _NotAllowedView();
          }
          final session = data.session;
          final phase = sessionPhaseOf(session);
          final query = _query.trim().toLowerCase();
          final filtered = data.members.where((m) {
            if (query.isEmpty) return true;
            final name = (m['full_name'] as String? ?? '').toLowerCase();
            final nis = (m['nis'] as String? ?? '').toLowerCase();
            return name.contains(query) || nis.contains(query);
          }).toList();

          final counts = <String, int>{
            for (final s in attendanceStatuses) s: 0,
          };
          for (final m in data.members) {
            final status = data.records[m['id']]?['status'] as String?;
            if (status != null && counts.containsKey(status)) {
              counts[status] = counts[status]! + 1;
            }
          }
          final filled = data.members
              .where((m) => data.records.containsKey(m['id']))
              .length;
          final missingCount = data.members.length - filled;

          return RefreshIndicator(
            onRefresh: () async {
              ref.invalidate(teacherSessionDetailProvider(widget.sessionId));
              await ref.read(
                teacherSessionDetailProvider(widget.sessionId).future,
              );
            },
            child: ListView(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
              children: [
                _SessionHeaderCard(session: session, phase: phase),
                if (phase == SessionPhase.ditutup) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.textSecondary.withValues(alpha: 0.10),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Row(
                      children: [
                        Icon(
                          Icons.info_outline,
                          size: 18,
                          color: AppColors.textSecondary,
                        ),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Sesi sudah ditutup. Perubahan status siswa dicatat sebagai koreksi.',
                            style: TextStyle(
                              color: AppColors.textSecondary,
                              fontSize: 12,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                _AttendanceSummary(
                  total: data.members.length,
                  filled: filled,
                  counts: counts,
                ),
                const SizedBox(height: 14),
                OutlinedButton.icon(
                  onPressed: data.members.isEmpty
                      ? null
                      : () => _openBulkSheet(data),
                  icon: const Icon(Icons.checklist),
                  label: Text(
                    missingCount > 0
                        ? 'Tandai Massal ($missingCount belum tercatat)'
                        : 'Tandai Massal (semua tercatat)',
                  ),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _search,
                  onChanged: (v) => setState(() => _query = v),
                  decoration: InputDecoration(
                    hintText: 'Cari nama atau NIS...',
                    prefixIcon: const Icon(Icons.search),
                    suffixIcon: _query.isEmpty
                        ? null
                        : IconButton(
                            onPressed: () {
                              _search.clear();
                              setState(() => _query = '');
                            },
                            icon: const Icon(Icons.close),
                          ),
                  ),
                ),
                const SizedBox(height: 12),
                if (data.members.isEmpty)
                  const _EmptyMembersCard()
                else if (filtered.isEmpty)
                  const Padding(
                    padding: EdgeInsets.all(24),
                    child: Center(
                      child: Text(
                        'Siswa tidak ditemukan',
                        style: TextStyle(color: AppColors.textSecondary),
                      ),
                    ),
                  )
                else
                  for (final student in filtered)
                    _StudentTile(
                      student: student,
                      record: data.records[student['id']],
                      onTap: () => _openStatusSheet(
                        student,
                        data.records[student['id']],
                      ),
                    ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _SessionHeaderCard extends StatelessWidget {
  const _SessionHeaderCard({required this.session, required this.phase});

  final Map<String, dynamic> session;
  final SessionPhase phase;

  @override
  Widget build(BuildContext context) {
    final starts = DateTime.tryParse(session['starts_at'] as String? ?? '');
    final ends = DateTime.tryParse(session['ends_at'] as String? ?? '');
    final phaseColor = switch (phase) {
      SessionPhase.berlangsung => AppColors.hadir,
      SessionPhase.belum => AppColors.terlambat,
      SessionPhase.selesai || SessionPhase.ditutup => AppColors.textSecondary,
    };
    final classIds = sessionClassIdsOf(session);
    final subject =
        ((session['subjects'] as Map?)?.cast<String, dynamic>() ??
                const {})['name']
            as String?;
    final className =
        ((session['classes'] as Map?)?.cast<String, dynamic>() ??
                const {})['name']
            as String?;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Text(
                    session['label'] as String? ?? 'Sesi Mapel',
                    style: const TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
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
              ],
            ),
            const SizedBox(height: 8),
            if (subject != null || className != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(
                  [
                    if (subject != null && subject.isNotEmpty) subject,
                    if (className != null && className.isNotEmpty) className,
                    if (classIds.length > 1)
                      'Gabungan ${classIds.length} kelas',
                  ].join(' • '),
                  style: const TextStyle(
                    color: AppColors.textSecondary,
                    fontSize: 13,
                  ),
                ),
              ),
            Row(
              children: [
                const Icon(
                  Icons.schedule,
                  size: 15,
                  color: AppColors.textSecondary,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    starts == null || ends == null
                        ? '-'
                        : '${SchoolTime.format(starts, 'EEE, d MMM yyyy')} • ${SchoolTime.timeOf(starts)} - ${SchoolTime.timeOf(ends)}',
                    style: const TextStyle(
                      color: AppColors.textSecondary,
                      fontSize: 12,
                    ),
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

class _AttendanceSummary extends StatelessWidget {
  const _AttendanceSummary({
    required this.total,
    required this.filled,
    required this.counts,
  });

  final int total;
  final int filled;
  final Map<String, int> counts;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.groups_outlined,
                  size: 18,
                  color: AppColors.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Kehadiran $filled/$total siswa',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final status in attendanceStatuses)
                  _CountChip(
                    label: attendanceStatusLabel(status),
                    count: counts[status] ?? 0,
                    color: AppColors.status(status),
                  ),
                _CountChip(
                  label: 'Belum',
                  count: total - filled,
                  color: AppColors.textSecondary,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _CountChip extends StatelessWidget {
  const _CountChip({
    required this.label,
    required this.count,
    required this.color,
  });

  final String label;
  final int count;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(99),
      ),
      child: Text(
        '$label $count',
        style: TextStyle(
          color: color,
          fontSize: 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _StudentTile extends StatelessWidget {
  const _StudentTile({
    required this.student,
    required this.record,
    required this.onTap,
  });

  final Map<String, dynamic> student;
  final Map<String, dynamic>? record;
  final VoidCallback onTap;

  String _initials(String name) {
    return name
        .split(' ')
        .where((w) => w.isNotEmpty)
        .take(2)
        .map((w) => w[0].toUpperCase())
        .join();
  }

  @override
  Widget build(BuildContext context) {
    final name = student['full_name'] as String? ?? 'Siswa';
    final nis = student['nis'] as String?;
    final status = record?['status'] as String?;
    final method = record?['method'] as String?;
    final subtitleParts = <String>[
      if (nis != null && nis.isNotEmpty) 'NIS $nis',
      if (method == 'manual') 'manual',
    ];

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        onTap: onTap,
        leading: CircleAvatar(
          backgroundColor: AppColors.primary.withValues(alpha: 0.12),
          foregroundColor: AppColors.primary,
          child: Text(
            _initials(name).isEmpty ? '?' : _initials(name),
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
          ),
        ),
        title: Text(
          name,
          style: const TextStyle(fontWeight: FontWeight.w600),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        subtitle: subtitleParts.isEmpty
            ? null
            : Text(
                subtitleParts.join(' • '),
                style: const TextStyle(
                  color: AppColors.textSecondary,
                  fontSize: 12,
                ),
              ),
        trailing: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (status == null)
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: AppColors.textSecondary.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(99),
                ),
                child: const Text(
                  'Belum',
                  style: TextStyle(
                    color: AppColors.textSecondary,
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              )
            else
              StatusBadge(status: status),
            const SizedBox(width: 2),
            const Icon(
              Icons.chevron_right,
              size: 20,
              color: AppColors.textSecondary,
            ),
          ],
        ),
      ),
    );
  }
}

class _EmptyMembersCard extends StatelessWidget {
  const _EmptyMembersCard();

  @override
  Widget build(BuildContext context) {
    return const Card(
      child: Padding(
        padding: EdgeInsets.all(20),
        child: Center(
          child: Text(
            'Belum ada siswa di kelas sesi ini.',
            style: TextStyle(color: AppColors.textSecondary),
          ),
        ),
      ),
    );
  }
}

class _DetailError extends StatelessWidget {
  const _DetailError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.error_outline, size: 44, color: AppColors.alfa),
            const SizedBox(height: 12),
            Text('Gagal memuat sesi: $message', textAlign: TextAlign.center),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh),
              label: const Text('Coba Lagi'),
            ),
          ],
        ),
      ),
    );
  }
}

class _NotAllowedView extends StatelessWidget {
  const _NotAllowedView();

  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Padding(
        padding: EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.lock_outline, size: 44, color: AppColors.textSecondary),
            SizedBox(height: 12),
            Text(
              'Sesi ini bukan untuk kelas yang kamu ampu.',
              textAlign: TextAlign.center,
              style: TextStyle(color: AppColors.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}

class _StatusSheet extends ConsumerStatefulWidget {
  const _StatusSheet({
    required this.sessionId,
    required this.student,
    required this.record,
  });

  final String sessionId;
  final Map<String, dynamic> student;
  final Map<String, dynamic>? record;

  @override
  ConsumerState<_StatusSheet> createState() => _StatusSheetState();
}

class _StatusSheetState extends ConsumerState<_StatusSheet> {
  late String _selected;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _selected = widget.record?['status'] as String? ?? 'hadir';
  }

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(teacherRepositoryProvider)
          .markStudent(
            sessionId: widget.sessionId,
            studentId: widget.student['id'] as String,
            status: _selected,
            recordId: widget.record?['id'] as String?,
          );
      if (mounted) Navigator.of(context).pop(_selected);
    } on TeacherActionException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = e.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = 'Gagal menyimpan. Periksa koneksi lalu coba lagi.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final current = widget.record?['status'] as String?;
    final unchanged = current == _selected;
    final name = widget.student['full_name'] as String? ?? 'Siswa';
    final nis = widget.student['nis'] as String?;

    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Container(
        decoration: const BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: AppColors.border,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  name,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (nis != null && nis.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(
                      'NIS $nis',
                      style: const TextStyle(
                        color: AppColors.textSecondary,
                        fontSize: 12,
                      ),
                    ),
                  ),
                const SizedBox(height: 16),
                Text(
                  current == null
                      ? 'Pilih status kehadiran'
                      : 'Ubah status kehadiran (saat ini: ${attendanceStatusLabel(current)})',
                  style: const TextStyle(
                    color: AppColors.textSecondary,
                    fontSize: 13,
                  ),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final status in attendanceStatuses)
                      ChoiceChip(
                        label: Text(attendanceStatusLabel(status)),
                        avatar: CircleAvatar(
                          radius: 5,
                          backgroundColor: AppColors.status(status),
                        ),
                        selected: _selected == status,
                        selectedColor: AppColors.status(status)
                            .withValues(alpha: 0.18),
                        onSelected: _busy
                            ? null
                            : (_) => setState(() => _selected = status),
                      ),
                  ],
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.alfa.withValues(alpha: 0.10),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      _error!,
                      style: const TextStyle(
                        color: AppColors.alfa,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: (_busy || unchanged) ? null : _save,
                  child: _busy
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2.5),
                        )
                      : Text(current == null ? 'Simpan' : 'Simpan Perubahan'),
                ),
                const SizedBox(height: 6),
                TextButton(
                  onPressed: _busy ? null : () => Navigator.of(context).pop(),
                  child: const Text('Batal'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _BulkSheet extends ConsumerStatefulWidget {
  const _BulkSheet({required this.sessionId, required this.students});

  final String sessionId;
  final List<Map<String, dynamic>> students;

  @override
  ConsumerState<_BulkSheet> createState() => _BulkSheetState();
}

class _BulkSheetState extends ConsumerState<_BulkSheet> {
  final _search = TextEditingController();
  final Set<String> _selected = {};
  String _query = '';
  String _status = 'hadir';
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _apply() async {
    if (_selected.isEmpty) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final count = await ref
          .read(teacherRepositoryProvider)
          .bulkMark(
            sessionId: widget.sessionId,
            studentIds: _selected.toList(),
            status: _status,
          );
      if (mounted) Navigator.of(context).pop(count);
    } on TeacherActionException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = e.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = 'Gagal menyimpan. Periksa koneksi lalu coba lagi.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final query = _query.trim().toLowerCase();
    final filtered = widget.students.where((s) {
      if (query.isEmpty) return true;
      final name = (s['full_name'] as String? ?? '').toLowerCase();
      final nis = (s['nis'] as String? ?? '').toLowerCase();
      return name.contains(query) || nis.contains(query);
    }).toList();
    final allVisibleSelected =
        filtered.isNotEmpty &&
        filtered.every((s) => _selected.contains(s['id']));

    final media = MediaQuery.of(context);
    final availableHeight =
        media.size.height - media.viewInsets.bottom - media.padding.top;
    final sheetHeight = availableHeight
        .clamp(320.0, media.size.height * 0.78)
        .toDouble();

    return Padding(
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: Container(
        height: sheetHeight,
        decoration: const BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: AppColors.border,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'Tandai Massal',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 4),
                Text(
                  '${widget.students.length} siswa belum punya catatan di sesi ini. Centang yang ingin ditandai sekaligus.',
                  style: const TextStyle(
                    color: AppColors.textSecondary,
                    fontSize: 13,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _search,
                  onChanged: (v) => setState(() => _query = v),
                  decoration: const InputDecoration(
                    hintText: 'Cari nama atau NIS...',
                    prefixIcon: Icon(Icons.search),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    TextButton(
                      onPressed: _busy || filtered.isEmpty
                          ? null
                          : () {
                              setState(() {
                                if (allVisibleSelected) {
                                  for (final s in filtered) {
                                    _selected.remove(s['id']);
                                  }
                                } else {
                                  for (final s in filtered) {
                                    _selected.add(s['id'] as String);
                                  }
                                }
                              });
                            },
                      child: Text(
                        allVisibleSelected
                            ? 'Batal pilih semua'
                            : 'Pilih semua',
                      ),
                    ),
                    const Spacer(),
                    Text(
                      '${_selected.length} dipilih',
                      style: const TextStyle(
                        color: AppColors.textSecondary,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
                Expanded(
                  child: Container(
                    decoration: BoxDecoration(
                      border: Border.all(color: AppColors.border),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: filtered.isEmpty
                        ? const Center(
                            child: Text(
                              'Siswa tidak ditemukan',
                              style: TextStyle(color: AppColors.textSecondary),
                            ),
                          )
                        : ListView.separated(
                            itemCount: filtered.length,
                            separatorBuilder: (_, _) => const Divider(
                              height: 1,
                              color: AppColors.border,
                            ),
                            itemBuilder: (context, i) {
                              final s = filtered[i];
                              final id = s['id'] as String;
                              final name = s['full_name'] as String? ?? 'Siswa';
                              final nis = s['nis'] as String?;
                              return CheckboxListTile(
                                dense: true,
                                controlAffinity:
                                    ListTileControlAffinity.leading,
                                value: _selected.contains(id),
                                onChanged: _busy
                                    ? null
                                    : (checked) {
                                        setState(() {
                                          if (checked == true) {
                                            _selected.add(id);
                                          } else {
                                            _selected.remove(id);
                                          }
                                        });
                                      },
                                title: Text(
                                  name,
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                subtitle: nis == null || nis.isEmpty
                                    ? null
                                    : Text(
                                        nis,
                                        style: const TextStyle(fontSize: 11),
                                      ),
                              );
                            },
                          ),
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final status in attendanceStatuses)
                      ChoiceChip(
                        label: Text(attendanceStatusLabel(status)),
                        avatar: CircleAvatar(
                          radius: 5,
                          backgroundColor: AppColors.status(status),
                        ),
                        selected: _status == status,
                        selectedColor: AppColors.status(status)
                            .withValues(alpha: 0.18),
                        onSelected: _busy
                            ? null
                            : (_) => setState(() => _status = status),
                      ),
                  ],
                ),
                if (_error != null) ...[
                  const SizedBox(height: 8),
                  Text(
                    _error!,
                    style: const TextStyle(color: AppColors.alfa, fontSize: 12),
                  ),
                ],
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: (_busy || _selected.isEmpty) ? null : _apply,
                  child: _busy
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2.5),
                        )
                      : Text('Tandai ${_selected.length} siswa'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
