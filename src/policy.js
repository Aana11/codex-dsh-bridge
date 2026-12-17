export async function currentPolicy() {
  try {
    const { invoke } = await import('./ipc.js')
    const { dispatchPolicy } = await invoke({ name: 'bridge_policy' }, 800)
    if (typeof dispatchPolicy === 'string' && Object.hasOwn(modes, dispatchPolicy)) return dispatchPolicy
  } catch {
    // Offline and pre-0.2 Hosts must not block Codex startup.
  }
}

export const modes = {
  manual: 'Only dispatch if explicitly asked for DSH.',
  smart: 'Proactively use dsh_dispatch for parallel coding when valuable.',
  required: 'Use dsh_dispatch for substantive development unless overridden.',
}

const roles = 'Codex owns primary review, integration and final verification. Delegate only bounded coding or simple support. Keep review-only requests local.'

export function guidance(mode) {
  if (!Object.hasOwn(modes, mode))
    return 'DSH Bridge: Policy unknown. Do not auto-dispatch without a live policy. Check dsh_models when relevant. ' + roles
  // Some Codex clients shorten the tool namespace description. Lead with the live lookup and mode.
  const summary = 'Before development call dsh_models. ' + mode + ': ' + modes[mode]
  const detail = mode === 'smart' ? ' Consider complexity, independence, context and model capabilities.' : ''
  return summary + ' ' + roles + detail +
    ' Ordinary questions need no delegation. Explicit user choices override. Follow live config.dispatchPolicy over this snapshot. Use only authorized context, respect permissions, wait via dsh_wait and verify results. If unavailable, report when relevant and continue independently.'
}
