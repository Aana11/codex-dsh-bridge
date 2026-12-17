import { currentPolicy, guidance } from './policy.js'

// Discard stdin. Never forward a prompt, project path or transcript to the Host.
process.stdin.resume()
const hookEventName = process.argv[2]
const additionalContext = guidance(await currentPolicy())
console.log(JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext } }))
