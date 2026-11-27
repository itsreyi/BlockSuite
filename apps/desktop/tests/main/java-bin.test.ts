import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { resolveJavaBin } from '../../src/main/services/javaBin'

const RES = '/app/resources'
const winJre = join(RES, 'jre', 'bin', 'java.exe')
const nixJre = join(RES, 'jre', 'bin', 'java')

describe('resolveJavaBin', () => {
  it('prefers an explicit non-empty JAVA_BIN override', () => {
    expect(resolveJavaBin({
      isPackaged: true, resourcesPath: RES, platform: 'win32',
      env: { JAVA_BIN: 'C:/custom/java.exe' }, exists: () => true
    })).toBe('C:/custom/java.exe')
  })

  it('treats an empty JAVA_BIN as unset', () => {
    expect(resolveJavaBin({
      isPackaged: false, resourcesPath: RES, platform: 'win32',
      env: { JAVA_BIN: '' }, exists: () => false
    })).toBe('java')
  })

  it('uses the bundled JRE when packaged and it exists (win32 → java.exe)', () => {
    expect(resolveJavaBin({
      isPackaged: true, resourcesPath: RES, platform: 'win32',
      env: {}, exists: (p) => p === winJre
    })).toBe(winJre)
  })

  it('uses the bundled JRE path without .exe on non-windows', () => {
    expect(resolveJavaBin({
      isPackaged: true, resourcesPath: RES, platform: 'linux',
      env: {}, exists: (p) => p === nixJre
    })).toBe(nixJre)
  })

  it('falls back to java when packaged but the JRE is missing', () => {
    expect(resolveJavaBin({
      isPackaged: true, resourcesPath: RES, platform: 'win32',
      env: {}, exists: () => false
    })).toBe('java')
  })

  it('falls back to java when not packaged', () => {
    expect(resolveJavaBin({
      isPackaged: false, resourcesPath: RES, platform: 'win32',
      env: {}, exists: () => true
    })).toBe('java')
  })
})
