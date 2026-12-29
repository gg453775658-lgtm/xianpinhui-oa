interface LocalListenConfig {
  readonly host: '127.0.0.1';
  readonly port: number;
}

export function readLocalListenConfig(env: Readonly<Record<string, string | undefined>>): LocalListenConfig {
  // Production startup is deliberately absent from this foundation PR.
  if (env.NODE_ENV?.toLowerCase() === 'production') throw new Error('Production startup is not supported by OA-010A');
  const rawPort = env.PORT ?? '8789';
  if (rawPort.trim() !== rawPort || !/^[1-9][0-9]{0,4}$/.test(rawPort) || Number(rawPort) > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535');
  }
  return { host: '127.0.0.1', port: Number(rawPort) };
}
