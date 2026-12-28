"""Failed-attempt limiter for setup, login and register."""

from threading import Lock

MAX_FAILURES = 5
WINDOW_MS = 15 * 60 * 1000


class RateLimiter:
    # shortcut: in memory and per process; move to the database if the server ever runs several workers.
    def __init__(self) -> None:
        self.failures: dict[str, list[int]] = {}
        self.lock = Lock()

    def _recent(self, ip: str, now: int) -> list[int]:
        recent = [t for t in self.failures.get(ip, []) if now - t < WINDOW_MS]
        if recent:
            self.failures[ip] = recent
        else:
            self.failures.pop(ip, None)
        return recent

    def attempt(self, ip: str, now: int) -> bool:
        """Counts as failed until `take_back`: checking a password is slow, and guesses sent at once must not all pass. False: blocked."""
        with self.lock:
            recent = self._recent(ip, now)
            if len(recent) >= MAX_FAILURES:
                return False
            self.failures[ip] = [*recent, now]
            return True

    def take_back(self, ip: str, now: int) -> None:
        with self.lock:
            if now in self.failures.get(ip, []):
                self.failures[ip].remove(now)
