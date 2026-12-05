export const PRODUCTION_SUPABASE_PROJECT_REF: string

export function resolveViteBasePath(command: string, override?: string): string

export interface PreviewBuildEnvironment {
  PREVIEW_SUPABASE_URL?: string
  PREVIEW_SUPABASE_PUBLISHABLE_KEY?: string
  PREVIEW_BASE_PATH?: string
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
  VITE_BASE_PATH?: string
}

export interface ValidatedPreviewBuildEnvironment {
  projectRef: string
  supabaseUrl: string
  publishableKey: string
  basePath: string
}

export function validatePreviewBuildEnvironment(env: PreviewBuildEnvironment): ValidatedPreviewBuildEnvironment
