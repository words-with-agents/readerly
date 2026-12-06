const shellSafe = /^[\w@%+=:,./-]+$/;

export function quoteShellArg(arg: string): string {
  return shellSafe.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`;
}
