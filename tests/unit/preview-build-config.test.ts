import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PRODUCTION_SUPABASE_PROJECT_REF, resolveViteBasePath, validatePreviewBuildEnvironment } from '../../scripts/qa/preview-build-config.mjs'

const isolatedEnv = {
  PREVIEW_SUPABASE_URL: 'https://synthetic-preview-123.supabase.co',
  PREVIEW_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic-preview-key',
  PREVIEW_BASE_PATH: '/',
  VITE_SUPABASE_URL: 'https://synthetic-preview-123.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic-preview-key',
  VITE_BASE_PATH: '/',
}

function jwtWithRole(role: string) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ role })}.synthetic-signature`
}

describe('preview Vite build configuration', () => {
  it('keeps the production Pages path by default while allowing a separate root-host path', () => {
    expect(resolveViteBasePath('build')).toBe('/shopee-lin/')
    expect(resolveViteBasePath('serve')).toBe('/')
    expect(resolveViteBasePath('build', '/')).toBe('/')
    expect(resolveViteBasePath('build', '/customer-preview/')).toBe('/customer-preview/')
  })

  it.each(['customer-preview/', 'https://example.test/', '/customer/../production/', '/customer/?x=1', '/customer//'])('rejects unsafe VITE_BASE_PATH values: %s', (value) => {
    expect(() => resolveViteBasePath('build', value)).toThrow(/VITE_BASE_PATH must be a local absolute path/)
  })

  it('accepts a complete isolated preview configuration and returns its validated build settings', () => {
    expect(validatePreviewBuildEnvironment(isolatedEnv)).toEqual({
      projectRef: 'synthetic-preview-123',
      supabaseUrl: 'https://synthetic-preview-123.supabase.co',
      publishableKey: 'sb_publishable_synthetic-preview-key',
      basePath: '/',
    })
  })

  it('requires dedicated preview-only values and a matching Vite build environment', () => {
    expect(() => validatePreviewBuildEnvironment({})).toThrow(/PREVIEW_SUPABASE_URL, PREVIEW_SUPABASE_PUBLISHABLE_KEY, PREVIEW_BASE_PATH/)
    expect(() => validatePreviewBuildEnvironment({ ...isolatedEnv, VITE_SUPABASE_URL: 'https://other-preview.supabase.co' }))
      .toThrow(/VITE_SUPABASE_URL must exactly match PREVIEW_SUPABASE_URL/)
    expect(() => validatePreviewBuildEnvironment({ ...isolatedEnv, VITE_BASE_PATH: '/different/' }))
      .toThrow(/VITE_BASE_PATH must exactly match PREVIEW_BASE_PATH/)
  })

  it('rejects the production project ref and never echoes URLs or keys in the error', () => {
    const productionUrl = `https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`
    expect(() => validatePreviewBuildEnvironment({
      ...isolatedEnv,
      PREVIEW_SUPABASE_URL: productionUrl,
      VITE_SUPABASE_URL: productionUrl,
    })).toThrow(/points to the production Supabase project/)
  })

  it.each(['sb_secret_synthetic-key', jwtWithRole('service_role'), jwtWithRole('supabase_admin')])('rejects privileged keys without logging their values', (key) => {
    let message = ''
    try {
      validatePreviewBuildEnvironment({
        ...isolatedEnv,
        PREVIEW_SUPABASE_PUBLISHABLE_KEY: key,
        VITE_SUPABASE_PUBLISHABLE_KEY: key,
      })
    } catch (error) {
      message = error instanceof Error ? error.message : ''
    }
    expect(message).toMatch(/must not be a privileged\/service-role key/)
    expect(message).not.toContain(key)
  })

  it.each([
    'http://synthetic-preview-123.supabase.co',
    'https://synthetic-preview-123.supabase.co/rest/v1',
    'https://user:pass@synthetic-preview-123.supabase.co',
    'https://synthetic-preview-123.supabase.co:8443',
  ])('rejects non-root or non-HTTPS Supabase preview URLs: %s', (url) => {
    expect(() => validatePreviewBuildEnvironment({ ...isolatedEnv, PREVIEW_SUPABASE_URL: url, VITE_SUPABASE_URL: url }))
      .toThrow(/must be the HTTPS root URL of a hosted Supabase project/)
  })

  it('keeps the preview workflow separate from the production Pages deployment', () => {
    const workflow = readFileSync('.github/workflows/preview.yml', 'utf8')
    expect(workflow).toContain('workflow_dispatch:')
    expect(workflow).toContain('name: v021-preview')
    expect(workflow).toContain('vars.PREVIEW_SUPABASE_URL')
    expect(workflow).toContain('vars.PREVIEW_SUPABASE_PUBLISHABLE_KEY')
    expect(workflow).toContain('vars.PREVIEW_BASE_PATH')
    expect(workflow).toContain('actions/upload-artifact@v6')
    expect(workflow).not.toContain('github-pages')
    expect(workflow).not.toContain('pages: write')
    expect(workflow).not.toContain('actions/deploy-pages')
    expect(workflow).not.toContain('secrets.')
    expect(workflow).not.toContain(PRODUCTION_SUPABASE_PROJECT_REF)
  })

  it('makes the preview build shortcut run both config and artifact guards', () => {
    const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }
    const previewBuild = packageJson.scripts['build:preview']
    expect(previewBuild).toContain('node scripts/qa/verify-preview-build-env.mjs &&')
    expect(previewBuild).toContain('vite build --mode preview &&')
    expect(previewBuild).toContain('node scripts/qa/verify-preview-artifact.mjs dist')
  })
})
