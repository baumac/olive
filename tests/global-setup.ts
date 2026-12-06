import { appURL, photonPort, port } from './playwright.config'
import { superuserTokenEnv } from './api'
import { startApp } from './app'
import { startPhoton } from './photon'

// globalSetup starts the app for all tests. Playwright runs the returned
// function after the last test.
export default async function globalSetup() {
  const photon = await startPhoton(photonPort)
  try {
    const app = await startApp(
      port,
      {
        OLIVE_SIGN_IN_LIMIT: '10000',
        OLIVE_PHOTO_UPLOAD_LIMIT: '10000',
        OLIVE_PLACE_SEARCH_LIMIT: '10000',
        OLIVE_CREATE_LIMIT: '10000',
        OLIVE_EDIT_LIMIT: '10000',
        OLIVE_PLACES_URL: photon.url,
        OLIVE_MAP_TILE_URL: `${photon.url}/tiles/{z}/{x}/{y}.png`,
      },
      appURL,
    )
    // The test workers get the environment of this process.
    process.env[superuserTokenEnv] = app.superuserToken
    return async () => {
      await app.stop()
      await photon.stop()
    }
  } catch (err) {
    await photon.stop()
    throw err
  }
}
