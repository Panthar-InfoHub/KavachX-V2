// One-line logs. systemd/journald adds the time; read them with: journalctl -u kavach-watcher -f
function line(level: string, who: string, msg: string) {
  return `${level} [${who}] ${msg}`;
}

export const log = {
  info: (who: string, msg: string) => console.log(line("INFO", who, msg)),
  warn: (who: string, msg: string) => console.warn(line("WARN", who, msg)),
  error: (who: string, msg: string) => console.error(line("ERROR", who, msg)),
};
