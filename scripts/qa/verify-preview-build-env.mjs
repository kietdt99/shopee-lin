import { validatePreviewBuildEnvironment } from './preview-build-config.mjs'

try {
  const config = validatePreviewBuildEnvironment(process.env)
  process.stdout.write(`Preview build environment is valid (project ${config.projectRef}; base ${config.basePath}).\n`)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Preview environment validation failed.'}\n`)
  process.exitCode = 1
}
