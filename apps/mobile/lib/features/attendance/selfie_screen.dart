import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:device_info_plus/device_info_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/theme/app_colors.dart';

class SelfieScreen extends ConsumerStatefulWidget {
  const SelfieScreen({super.key, required this.token});

  final String token;

  @override
  ConsumerState<SelfieScreen> createState() => _SelfieScreenState();
}

class _SelfieScreenState extends ConsumerState<SelfieScreen> {
  final _picker = ImagePicker();
  XFile? _photo;
  bool _submitting = false;
  String? _error;
  String? _errorCode;

  /// Token sudah tidak bisa dipakai ulang (kedaluwarsa/tidak dikenal):
  /// pengguna wajib scan QR baru, bukan mengirim token yang sama.
  bool get _tokenDead =>
      _errorCode == 'QR_EXPIRED' || _errorCode == 'QR_INVALID';

  Future<void> _takePhoto() async {
    try {
      final file = await _picker.pickImage(
        source: ImageSource.camera,
        preferredCameraDevice: CameraDevice.front,
        imageQuality: 70,
        maxWidth: 720,
      );
      if (file != null) {
        if (!mounted) return;
        setState(() {
          _photo = file;
          _error = null;
          _errorCode = null;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Kamera tidak tersedia. Periksa izin kamera.';
          _errorCode = null;
        });
      }
    }
  }

  Future<Position> _getPosition() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      throw const _AbsenError('GPS mati. Aktifkan lokasi lalu coba lagi.');
    }
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied) {
      throw const _AbsenError('Izin lokasi ditolak.');
    }
    if (permission == LocationPermission.deniedForever) {
      throw const _AbsenError(
          'Izin lokasi diblokir permanen. Buka pengaturan aplikasi.');
    }
    try {
      return await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 15),
        ),
      );
    } on TimeoutException {
      throw const _AbsenError(
          'Sinyal GPS lemah. Pindah ke area terbuka lalu coba lagi.');
    }
  }

  Future<void> _submit() async {
    final photo = _photo;
    if (photo == null || _tokenDead) return;
    setState(() {
      _submitting = true;
      _error = null;
      _errorCode = null;
    });
    try {
      final position = await _getPosition();
      final android = await DeviceInfoPlugin().androidInfo;
      final bytes = await photo.readAsBytes();

      final res = await Supabase.instance.client.functions.invoke(
        'submit-attendance',
        body: {
          'token': widget.token,
          'latitude': position.latitude,
          'longitude': position.longitude,
          'accuracy': position.accuracy,
          'device_id': android.id,
          'selfie_base64': base64Encode(bytes),
        },
      );
      final data = (res.data as Map?)?.cast<String, dynamic>() ?? {};
      if (data['ok'] != true) {
        throw _AbsenError(
          data['message'] as String? ?? 'Gagal absen',
          code: data['error'] as String?,
        );
      }
      if (mounted) context.pushReplacement('/sukses', extra: data);
    } on _AbsenError catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _errorCode = e.code;
        });
      }
    } on FunctionException catch (e) {
      if (mounted) {
        final parsed = _parseFunctionError(e);
        setState(() {
          _error = parsed.message;
          _errorCode = parsed.code;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Terjadi kesalahan. Periksa koneksi internet.';
          _errorCode = null;
        });
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  ({String? code, String message}) _parseFunctionError(FunctionException e) {
    // Status 0 = gagal jaringan (bukan respons HTTP dari server).
    if (e.status == 0) {
      return (
        code: 'NETWORK',
        message: 'Tidak ada koneksi internet. Periksa jaringan lalu coba lagi.',
      );
    }
    final details = e.details;
    try {
      final Object? decoded = details is Map
          ? details
          : details is String && details.isNotEmpty
              ? jsonDecode(details)
              : null;
      final map = decoded is Map ? decoded : null;
      final message = map?['message'];
      final code = map?['error'];
      if (message is String && message.isNotEmpty) {
        return (code: code is String ? code : null, message: message);
      }
    } catch (_) {
      // abaikan, pakai pesan default
    }
    return (code: null, message: 'Gagal absen (kode ${e.status}).');
  }

  @override
  Widget build(BuildContext context) {
    final photo = _photo;
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Ambil Selfie')),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Card(
                  clipBehavior: Clip.antiAlias,
                  child: photo == null
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(20),
                                  decoration: BoxDecoration(
                                    color: AppColors.primary
                                        .withValues(alpha: 0.10),
                                    shape: BoxShape.circle,
                                  ),
                                  child: const Icon(Icons.face_retouching_natural,
                                      size: 56, color: AppColors.primary),
                                ),
                                const SizedBox(height: 16),
                                Text(
                                  'Ambil selfie sebagai bukti kehadiran',
                                  textAlign: TextAlign.center,
                                  style: textTheme.bodyMedium?.copyWith(
                                      color: AppColors.textSecondary),
                                ),
                              ],
                            ),
                          ),
                        )
                      : Image.file(File(photo.path), fit: BoxFit.cover),
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.alfa.withValues(alpha: 0.10),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.error_outline,
                          color: AppColors.alfa, size: 20),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _error!,
                          style: const TextStyle(color: AppColors.alfa),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 16),
              if (photo == null)
                FilledButton.icon(
                  onPressed: _takePhoto,
                  icon: const Icon(Icons.camera_front),
                  label: const Text('Buka Kamera'),
                )
              else ...[
                FilledButton.icon(
                  onPressed: (_submitting || _tokenDead) ? null : _submit,
                  icon: _submitting
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                              strokeWidth: 2.5, color: Colors.white),
                        )
                      : const Icon(Icons.send),
                  label: Text(_submitting ? 'Mengirim...' : 'Kirim Absensi'),
                ),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  onPressed: _submitting ? null : _takePhoto,
                  icon: const Icon(Icons.refresh),
                  label: const Text('Ulangi Foto'),
                ),
                if (_tokenDead) ...[
                  const SizedBox(height: 10),
                  FilledButton.icon(
                    onPressed: _submitting
                        ? null
                        : () => context.pushReplacement('/scan'),
                    icon: const Icon(Icons.qr_code_scanner),
                    label: const Text('Scan Ulang QR'),
                  ),
                ],
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _AbsenError implements Exception {
  const _AbsenError(this.message, {this.code});
  final String message;
  final String? code;
}
