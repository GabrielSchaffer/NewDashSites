export function log(level, message, fields = {}) {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    message,
    ...fields,
  });
  if (level === 'error') {
    console.error(line);
    return;
  }
  console.log(line);
}
