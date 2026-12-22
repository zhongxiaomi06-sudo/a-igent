import type {PlaywrightTestArgs, PlaywrightTestOptions, PlaywrightWorkerArgs, PlaywrightWorkerOptions, TestType} from '@playwright/test'
export {expect} from '@playwright/test'

/** Call once after navigation, immediately before the user task. */
type Guide = (successSelector: string) => Promise<void>
export const test: TestType<PlaywrightTestArgs & PlaywrightTestOptions & {guide: Guide}, PlaywrightWorkerArgs & PlaywrightWorkerOptions>
