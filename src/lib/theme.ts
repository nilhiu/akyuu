export type ThemeMode = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'akyuu:theme'

export function readStoredTheme(): ThemeMode {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const isDark = mode === 'dark'
  if (root.classList.contains('dark') === isDark && root.style.colorScheme === mode) {
    return
  }
  root.classList.add('theme-switching')
  root.classList.toggle('dark', isDark)
  root.style.colorScheme = mode
  // Flush computed styles while transitions are suppressed so toggling .dark flips in one frame
  // instead of firing hundreds of simultaneous OKLCH color transitions across the workspace.
  void root.offsetHeight
  root.classList.remove('theme-switching')
}

export function persistTheme(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode)
  } catch {
    // Ignore storage failures in restricted or private browser contexts.
  }
}
