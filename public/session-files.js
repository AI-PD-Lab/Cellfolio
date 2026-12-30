// File import is offline. Only the object list and a requested trace are
// returned. In particular, never send a serialized object tree to the editor.
const SessionFiles = (() => {
  const { check, inflate, maxFile } = SessionBytes
  const isSession = (name) => /\.(pse|pze|psw|pzw|cxs)(\.gz)?$/i.test(name)
  async function open(bytes, name) {
    check(
      typeof name === 'string' && name.length <= 512 && isSession(name),
      'Choose a PyMOL PSE or ChimeraX CXS file.',
    )
    check(
      bytes instanceof Uint8Array && bytes.length > 0 && bytes.length <= maxFile,
      'Choose a session up to 32 MB.',
    )
    const cx = /\.cxs(?:\.gz)?$/i.test(name)
    if (bytes[0] === 31 && bytes[1] === 139) bytes = await inflate(bytes, 'gzip')
    if (cx && bytes[0] === 4 && bytes[1] === 34) bytes = SessionLZ4.decode(bytes)
    if (!cx && bytes[0] === 0x78) bytes = await inflate(bytes, 'deflate')
    return cx ? ChimeraDrawing.open(bytes) : PyMolDrawing.open(bytes)
  }
  function message(e) {
    return e?.constructor === Error && e.message?.length < 256
      ? e.message
      : 'Unable to read this drawing. Choose a saved PyMOL or ChimeraX session with embedded protein positions.'
  }
  return { open, message }
})()
