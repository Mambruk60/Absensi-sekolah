import 'package:absensi_sekolah/core/theme/app_colors.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('warna status kehadiran konsisten', () {
    expect(AppColors.status('hadir'), AppColors.hadir);
    expect(AppColors.status('terlambat'), AppColors.terlambat);
    expect(AppColors.status('izin'), AppColors.izin);
    expect(AppColors.status('sakit'), AppColors.sakit);
    expect(AppColors.status('alfa'), AppColors.alfa);
    expect(AppColors.status('tidak-dikenal'), AppColors.textSecondary);
  });
}
