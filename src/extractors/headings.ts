// Tracks the current heading path while walking a document top to bottom.
export class HeadingTrail {
  private readonly stack: Array<{ level: number; text: string }> = [];

  push(level: number, text: string): void {
    while (this.stack.length > 0 && this.stack[this.stack.length - 1]!.level >= level) {
      this.stack.pop();
    }
    this.stack.push({ level, text: text.trim() });
  }

  current(): string | undefined {
    if (this.stack.length === 0) return undefined;
    return this.stack.map((h) => h.text).join(" > ");
  }
}
