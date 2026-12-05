// Public project ref, kept in sync with the hosted project ref in supabase/config.toml.
export const PRODUCTION_SUPABASE_PROJECT_REF = 'wrcaejfcifbvmzcuukrd'

const SUPABASE_PROJECT_HOST = /^([a-z0-9-]+)\.supabase\.co$/i
const BASE_PATH_SEGMENT = /^[a-z0-9._~-]+$/i

export function resolveViteBasePath(command, override) {
  const value = typeof override === 'string' && override.trim()
    ? override.trim()
    : command === 'build' ? '/shopee-lin/' : '/'

  if (value === '/') return value
  const segments = value.startsWith('/') && value.endsWith('/')
    ? value.slice(1, -1).split('/')
    : []
  if (!segments.length || segments.some((segment) => !BASE_PATH_SEGMENT.test(segment) || segment === '.' || segment === '..')) {
    throw new Error('VITE_BASE_PATH must be a local absolute path ending in /, such as / or /shopee-lin/.')
  }
  return value
}

function jwtRole(value) {
  const [header, payload, signature] = value.split('.')
  if (!header || !payload || !signature) return null
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return typeof decoded.role === 'string' ? decoded.role : null
  } catch {
    return null
  }
}

function isPrivilegedKey(value) {
  return /^sb_secret_/i.test(value) || ['service_role', 'supabase_admin'].includes(jwtRole(value))
}

function previewProjectRef(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('PREVIEW_SUPABASE_URL must be a valid isolated Supabase project URL.')
  }

  const match = SUPABASE_PROJECT_HOST.exec(url.hostname)
  if (url.protocol !== 'https:' || !match || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('PREVIEW_SUPABASE_URL must be the HTTPS root URL of a hosted Supabase project.')
  }

  const projectRef = match[1]
  if (projectRef.toLowerCase() === PRODUCTION_SUPABASE_PROJECT_REF) {
    throw new Error('Preview build points to the production Supabase project; no build was started.')
  }
  return projectRef
}

export function validatePreviewBuildEnvironment(env) {
  const previewUrl = env.PREVIEW_SUPABASE_URL?.trim() ?? ''
  const previewKey = env.PREVIEW_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''
  const previewBasePath = env.PREVIEW_BASE_PATH?.trim() ?? ''
  const missing = [
    ['PREVIEW_SUPABASE_URL', previewUrl],
    ['PREVIEW_SUPABASE_PUBLISHABLE_KEY', previewKey],
    ['PREVIEW_BASE_PATH', previewBasePath],
  ].filter(([, value]) => !value).map(([name]) => name)
  if (missing.length) {
    throw new Error(`Preview build requires these preview-only variables: ${missing.join(', ')}. No build was started.`)
  }

  const projectRef = previewProjectRef(previewUrl)
  if (isPrivilegedKey(previewKey)) {
    throw new Error('PREVIEW_SUPABASE_PUBLISHABLE_KEY must not be a privileged/service-role key. No build was started.')
  }
  if (env.VITE_SUPABASE_URL !== previewUrl) {
    throw new Error('VITE_SUPABASE_URL must exactly match PREVIEW_SUPABASE_URL. No build was started.')
  }
  if (env.VITE_SUPABASE_PUBLISHABLE_KEY !== previewKey) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY must exactly match PREVIEW_SUPABASE_PUBLISHABLE_KEY. No build was started.')
  }
  if (env.VITE_BASE_PATH !== previewBasePath) {
    throw new Error('VITE_BASE_PATH must exactly match PREVIEW_BASE_PATH. No build was started.')
  }

  const basePath = resolveViteBasePath('build', previewBasePath)
  return { projectRef, supabaseUrl: previewUrl, publishableKey: previewKey, basePath }
}
