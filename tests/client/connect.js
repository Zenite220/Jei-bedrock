// Joins a local, offline-mode test server. Sign-in is skipped: use it only with your own test server.
const http = require('http')
const { Client } = require('bedrock-protocol')

/** A dedicated server takes the WebRTC offer over HTTP on its own port; bedrock-protocol only knows LAN and Xbox signalling. */
function httpSignalling (client, port) {
  const net = client.connection.nethernet
  net.signalHandler = (signal) => {
    if (signal.type !== 'CONNECTREQUEST') return
    const request = http.request({ host: '127.0.0.1', port, path: `/v1/join/${net.networkId}`, method: 'POST',
      headers: { 'content-type': 'application/sdp', 'content-length': Buffer.byteLength(signal.data) } }, (response) => {
      let answer = ''
      response.on('data', (d) => { answer += d })
      response.on('end', () => {
        if (!answer.startsWith('v=0')) client.emit('error', new Error(`join refused: ${response.statusCode} ${answer}`))
        else net.handleSignal({ type: 'CONNECTRESPONSE', connectionId: net.connectionId, data: answer, networkId: net.serverNetworkId })
      })
    })
    request.on('error', (e) => client.emit('error', e))
    request.end(signal.data)
  }
}

const keys = {} // the server knows an unsigned player by their key, so someone who rejoins needs the same one

function join (username, port) {
  const client = new Client({ transport: 'nethernet', nethernet: { networkId: 1n }, host: '127.0.0.1', port, username, offline: true,
    version: '1.26.70', delayedInit: true, conLog: () => {}, connectTimeout: 15000, autoInitPlayer: true })
  client.init()
  if (keys[username]) Object.assign(client, keys[username])
  else keys[username] = Object.fromEntries(['ecdhKeyPair', 'publicKeyDER', 'privateKeyPEM', 'clientX509'].map((k) => [k, client[k]]))
  httpSignalling(client, port)
  // The offer has to carry the same self-made identity as the login that follows.
  client.on('session', () => client.createClientChain(null, true))
  const packs = { response_status: 'completed', response_status_name: 'resourcepackstackfinished', resourcepackids: [] }
  client.once('resource_packs_info', () => client.write('resource_pack_client_response', packs))
  client.once('resource_pack_stack', () => {
    client.write('resource_pack_client_response', packs)
    client.queue('request_chunk_radius', { chunk_radius: 4, max_radius: 4 })
  })
  client.connect()
  return client
}
module.exports = { join }
