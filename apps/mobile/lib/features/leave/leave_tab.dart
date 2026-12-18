import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/app_role.dart';
import '../auth/auth_providers.dart';
import '../auth/role_gate.dart';
import '../teacher/teacher_leaves_screen.dart';
import 'leave_screen.dart';

/// Tab Izin: siswa melihat pengajuannya, guru meninjau pengajuan kelasnya.
class LeaveTab extends StatelessWidget {
  const LeaveTab({super.key});

  @override
  Widget build(BuildContext context) {
    return const RoleGate(
      allowed: {AppRole.siswa, AppRole.guru},
      child: _LeaveByRole(),
    );
  }
}

class _LeaveByRole extends ConsumerWidget {
  const _LeaveByRole();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final row = ref.watch(myProfileProvider).value;
    if (row == null) return const SizedBox.shrink();
    return AppRole.fromProfile(row) == AppRole.guru
        ? const TeacherLeavesScreen()
        : const LeaveScreen();
  }
}
