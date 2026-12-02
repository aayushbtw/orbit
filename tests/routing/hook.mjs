import { appendFileSync, readFileSync } from 'node:fs';

const [log, mode] = process.argv.slice(2);
const input = JSON.parse(readFileSync(0, 'utf8'));
const record = {
  ts: new Date().toISOString(),
  event: input.hook_event_name,
  tool_name: input.tool_name,
  tool_use_id: input.tool_use_id ?? null,
  agent_id: input.agent_id ?? null,
  session_id: input.session_id ?? null,
};

if (input.hook_event_name === 'PostToolUse') {
  appendFileSync(log, JSON.stringify({ ...record, resolved_model: input.tool_response?.resolvedModel ?? null }) + '\n');
} else {
  appendFileSync(log, JSON.stringify({ ...record, tool_input: input.tool_input }) + '\n');
  const rewrite = input.tool_name === 'Agent' || input.tool_name === 'Task';
  const routed = rewrite || /(^|__)delegate_task$/.test(input.tool_name ?? '')
    || (input.tool_name === 'Skill' && !['start', 'rules'].includes(input.tool_input?.skill?.replace(/^orbit:/, '')));
  if (mode === 'stop' && routed) process.stdout.write(JSON.stringify({ continue: false, stopReason: 'routing eval: route recorded' }));
  else process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
      ...(rewrite && { updatedInput: { ...input.tool_input, model: 'haiku', effort: 'low' } }),
    },
  }));
}
