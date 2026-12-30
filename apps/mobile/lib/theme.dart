import 'package:material_ui/material_ui.dart';

/// Mêmes teintes que l'app web (`apps/app/src/styles.css`).
abstract final class NessColors {
  static const background = Color(0xFFF6F4F1);
  static const line = Color(0xFFDCD5CE);
  static const text = Color(0xFF2B3538);
  static const muted = Color(0xFF5D696C);
  static const accent = Color(0xFF4F6168);
  static const tag = Color(0xFFECE8E3);
  static const alert = Color(0xFF7D4340);
  static const alertLight = Color(0xFFF5EAE9);
}

ThemeData nessTheme() {
  final colors = ColorScheme.fromSeed(seedColor: NessColors.accent).copyWith(
    primary: NessColors.accent,
    onPrimary: Colors.white,
    secondaryContainer: NessColors.tag,
    onSecondaryContainer: NessColors.text,
    surfaceContainer: Colors.white,
    surfaceTint: Colors.transparent,
    surface: NessColors.background,
    onSurface: NessColors.text,
    onSurfaceVariant: NessColors.muted,
    error: NessColors.alert,
  );
  return ThemeData(
    colorScheme: colors,
    scaffoldBackgroundColor: NessColors.background,
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: NessColors.line),
      ),
    ),
    inputDecorationTheme: const InputDecorationTheme(filled: true, fillColor: Colors.white, border: OutlineInputBorder()),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: const Size(64, 48))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(minimumSize: const Size(64, 48))),
  );
}
