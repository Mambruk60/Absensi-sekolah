import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/theme/app_colors.dart';
import '../../core/widgets/status_badge.dart';
import '../auth/auth_providers.dart';

final _myLeavesProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final uid = await ref.watch(authUidProvider.future);
  if (uid == null) return [];
  final client = Supabase.instance.client;
  final rows = await client
      .from('leave_requests')
      .select(
          'id, type, start_date, end_date, reason, status, created_at, attachment_path')
      .eq('student_id', uid)
      .order('created_at', ascending: false)
      .limit(50);
  return (rows as List).cast<Map<String, dynamic>>();
});

class LeaveScreen extends ConsumerStatefulWidget {
  const LeaveScreen({super.key});

  @override
  ConsumerState<LeaveScreen> createState() => _LeaveScreenState();
}

class _LeaveScreenState extends ConsumerState<LeaveScreen> {
  final _reason = TextEditingController();
  final _picker = ImagePicker();
  String _type = 'izin';
  DateTimeRange? _range;
  XFile? _attachment;
  bool _submitting = false;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _pickRange() async {
    final now = DateTime.now();
    final picked = await showDateRangePicker(
      context: context,
      firstDate: now.subtract(const Duration(days: 30)),
      lastDate: now.add(const Duration(days: 60)),
      initialDateRange: _range,
    );
    if (picked != null && mounted) setState(() => _range = picked);
  }

  Future<void> _pickAttachment() async {
    try {
      final file = await _picker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 60,
        maxWidth: 1280,
      );
      if (file != null && mounted) setState(() => _attachment = file);
    } catch (_) {
      if (mounted) _toast('Gagal membuka galeri. Coba lagi.');
    }
  }

  Future<void> _submit() async {
    final range = _range;
    if (range == null) {
      _toast('Pilih tanggal izin dulu');
      return;
    }
    setState(() => _submitting = true);
    String? uploadedPath;
    try {
      final client = Supabase.instance.client;
      final uid = client.auth.currentUser!.id;
      final profile = await ref.read(myProfileProvider.future);
      final schoolId = profile?['school_id'] as String?;
      if (schoolId == null) throw Exception('Profil sekolah tidak ditemukan');

      String? attachmentPath;
      final attachment = _attachment;
      if (attachment != null) {
        final bytes = await attachment.readAsBytes();
        final ext = attachment.name.split('.').last.toLowerCase();
        final (suffix, contentType) = switch (ext) {
          'jpg' || 'jpeg' => ('jpg', 'image/jpeg'),
          'png' => ('png', 'image/png'),
          'webp' => ('webp', 'image/webp'),
          _ => throw const _LeaveError(
              'Format lampiran tidak didukung. Gunakan JPG/PNG.')
        };
        final path =
            '$schoolId/$uid/${DateTime.now().millisecondsSinceEpoch}.$suffix';
        await client.storage
            .from('leave-attachments')
            .uploadBinary(path, bytes,
                fileOptions: FileOptions(contentType: contentType));
        attachmentPath = path;
        uploadedPath = path;
      }

      await client.from('leave_requests').insert({
        'student_id': uid,
        'type': _type,
        'start_date': DateFormat('yyyy-MM-dd').format(range.start),
        'end_date': DateFormat('yyyy-MM-dd').format(range.end),
        'reason': _reason.text.trim(),
        'attachment_path': attachmentPath,
      });

      if (!mounted) return;
      setState(() {
        _range = null;
        _attachment = null;
        _reason.clear();
        _type = 'izin';
      });
      ref.invalidate(_myLeavesProvider);
      _toast('Pengajuan terkirim, menunggu persetujuan');
    } catch (e) {
      // Jangan tinggalkan lampiran yatim di storage.
      if (uploadedPath != null) {
        try {
          await Supabase.instance.client.storage
              .from('leave-attachments')
              .remove([uploadedPath]);
        } catch (_) {
          // abaikan kegagalan bersih-bersih
        }
      }
      _toast(e is _LeaveError
          ? e.message
          : 'Gagal mengirim pengajuan. Periksa koneksi lalu coba lagi.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  void _toast(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final leaves = ref.watch(_myLeavesProvider);
    final dateFormat = DateFormat('d MMM yyyy', 'id_ID');
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Izin & Sakit')),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(_myLeavesProvider.future),
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('Ajukan Izin / Sakit',
                        style: textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 12),
                    SegmentedButton<String>(
                      segments: const [
                        ButtonSegment(
                            value: 'izin',
                            label: Text('Izin'),
                            icon: Icon(Icons.event_busy)),
                        ButtonSegment(
                            value: 'sakit',
                            label: Text('Sakit'),
                            icon: Icon(Icons.sick_outlined)),
                      ],
                      selected: {_type},
                      onSelectionChanged: (s) =>
                          setState(() => _type = s.first),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: _pickRange,
                      icon: const Icon(Icons.date_range),
                      label: Text(
                        _range == null
                            ? 'Pilih Tanggal'
                            : '${dateFormat.format(_range!.start)} - ${dateFormat.format(_range!.end)}',
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _reason,
                      maxLines: 3,
                      decoration: const InputDecoration(
                        labelText: 'Alasan (opsional)',
                        alignLabelWithHint: true,
                      ),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: _pickAttachment,
                      icon: const Icon(Icons.attach_file),
                      label: Text(_attachment == null
                          ? 'Lampirkan Surat (opsional)'
                          : 'Surat terpilih ✓'),
                    ),
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: _submitting ? null : _submit,
                      child: _submitting
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child:
                                  CircularProgressIndicator(strokeWidth: 2.5),
                            )
                          : const Text('Kirim Pengajuan'),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),
            Text('Pengajuan Saya',
                style:
                    textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            ...leaves.when(
              loading: () => [
                const Center(
                    child: Padding(
                        padding: EdgeInsets.all(24),
                        child: CircularProgressIndicator())),
              ],
              error: (e, _) => [Text('Gagal memuat: $e')],
              data: (rows) => rows.isEmpty
                  ? [
                      const Padding(
                        padding: EdgeInsets.all(24),
                        child: Center(
                          child: Text('Belum ada pengajuan',
                              style:
                                  TextStyle(color: AppColors.textSecondary)),
                        ),
                      ),
                    ]
                  : [
                      for (final row in rows)
                        Card(
                          margin: const EdgeInsets.only(bottom: 10),
                          child: ListTile(
                            leading: Icon(
                              row['type'] == 'sakit'
                                  ? Icons.sick_outlined
                                  : Icons.event_busy,
                              color: row['type'] == 'sakit'
                                  ? AppColors.sakit
                                  : AppColors.izin,
                            ),
                            title: Text(
                              '${row['type'] == 'sakit' ? 'Sakit' : 'Izin'} • '
                              '${_formatRange(row, dateFormat)}',
                              style:
                                  const TextStyle(fontWeight: FontWeight.w600),
                            ),
                            subtitle: (row['reason'] as String?)?.isNotEmpty ==
                                    true
                                ? Text(row['reason'] as String,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis)
                                : null,
                            trailing: StatusBadge(
                                status: row['status'] as String? ?? 'pending'),
                          ),
                        ),
                    ],
            ),
          ],
        ),
      ),
    );
  }

  String _formatRange(Map<String, dynamic> row, DateFormat format) {
    final start = DateTime.tryParse(row['start_date'] as String? ?? '');
    final end = DateTime.tryParse(row['end_date'] as String? ?? '');
    if (start == null || end == null) return '-';
    if (start == end) return format.format(start);
    return '${format.format(start)} - ${format.format(end)}';
  }
}

class _LeaveError implements Exception {
  const _LeaveError(this.message);
  final String message;
}
