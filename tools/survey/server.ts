import { createServer } from 'vite'

// Use a separate loopback listener for each job so sibling worktrees
// cannot supply another revision's data, shaders or camera settings.
export async function surveyServer() {
  const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  return { origin: new URL(server.resolvedUrls!.local[0]).origin, close: () => server.close() }
}

if (import.meta.main) {
  const server = await surveyServer()
  console.log('Survey dashboard at ' + server.origin + '/tools/survey/')
}
