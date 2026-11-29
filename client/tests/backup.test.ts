import { describe, expect, it } from 'vitest';
import { BackupStore, type StorageLike } from '../src/core/backup';

class MemStorage implements StorageLike {
  data = new Map<string, string>();
  failWrites = false;
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

describe('local backup', () => {
  it('stores and returns the pending answers of an attempt, and removes the entry when nothing is pending', () => {
    const st = new MemStorage();
    const b = new BackupStore(st);
    b.savePending('att1', { q1: 'a1', q2: null });
    expect(b.loadPending('att1')).toEqual({ q1: 'a1', q2: null });
    expect(b.loadPending('other')).toEqual({});
    b.savePending('att1', {});
    expect(st.length).toBe(0);
  });

  it('caches the exam payload for reopening during an outage, and clear() removes everything of that attempt', () => {
    const st = new MemStorage();
    const b = new BackupStore(st, () => 1000);
    b.savePayload('att1', { questions: [1, 2] });
    b.savePending('att1', { q1: 'a1' });
    b.savePending('att2', { q9: 'z' });
    expect(b.loadPayload<{ questions: number[] }>('att1')).toEqual({ payload: { questions: [1, 2] }, savedAt: 1000 });
    b.clear('att1');
    expect(b.loadPayload('att1')).toBeNull();
    expect(b.loadPending('att1')).toEqual({});
    expect(b.loadPending('att2')).toEqual({ q9: 'z' });
  });

  it('keeps a full local copy of the chosen answers, separate from the unsent ones, and clear() removes it too', () => {
    const st = new MemStorage();
    const b = new BackupStore(st);
    b.saveAnswers('att1', { q1: 'a1', q2: 'b2', q3: null });
    b.savePending('att1', { q3: null });
    expect(b.loadAnswers('att1')).toEqual({ q1: 'a1', q2: 'b2', q3: null });
    expect(b.loadPending('att1')).toEqual({ q3: null });
    b.clear('att1');
    expect(b.loadAnswers('att1')).toEqual({});
    expect(st.length).toBe(0);
  });

  it('lists the attempts that have an exam copy on this device', () => {
    const st = new MemStorage();
    const b = new BackupStore(st);
    b.savePayload('attA', { q: 1 });
    b.savePayload('attB', { q: 2 });
    b.savePending('attC', { q: 'x' }); // answers only, no exam copy
    st.setItem('ciq:attempt:attD:payload', 'garbage');
    expect(b.cachedAttemptIds().sort()).toEqual(['attA', 'attB']);
    expect(new BackupStore(null).cachedAttemptIds()).toEqual([]);
  });

  it('ignores corrupt or foreign data instead of failing', () => {
    const st = new MemStorage();
    const b = new BackupStore(st);
    st.setItem('ciq:attempt:att1:pending', '{not json');
    expect(b.loadPending('att1')).toEqual({});
    st.setItem('ciq:attempt:att2:pending', JSON.stringify({ v: 9, savedAt: 1, data: { q: 'a' } }));
    expect(b.loadPending('att2')).toEqual({});
    st.setItem('ciq:attempt:att3:pending', JSON.stringify({ v: 1, savedAt: 1, data: { q1: 'ok', q2: 42, q3: null } }));
    expect(b.loadPending('att3')).toEqual({ q1: 'ok', q3: null }); // only strings and null survive
  });

  it('never throws: a full or blocked storage turns healthy off, and no storage at all is handled', () => {
    const st = new MemStorage();
    const b = new BackupStore(st);
    expect(b.healthy).toBe(true);
    st.failWrites = true;
    b.savePending('att1', { q1: 'a1' });
    expect(b.healthy).toBe(false);
    const none = new BackupStore(null);
    expect(none.healthy).toBe(false);
    none.savePending('a', { q: 'x' });
    expect(none.loadPending('a')).toEqual({});
    expect(none.loadPayload('a')).toBeNull();
  });

  it('sweep() forgets old and corrupt copies but never touches other keys or fresh attempts', () => {
    const st = new MemStorage();
    let now = 0;
    const b = new BackupStore(st, () => now);
    b.savePending('old', { q: 'a' });
    now = 4 * 24 * 3_600_000;
    b.savePending('fresh', { q: 'b' });
    st.setItem('ciq:attempt:junk:pending', 'garbage');
    st.setItem('something-else', 'keep me');
    b.sweep();
    expect(b.loadPending('old')).toEqual({});
    expect(b.loadPending('fresh')).toEqual({ q: 'b' });
    expect(st.getItem('ciq:attempt:junk:pending')).toBeNull();
    expect(st.getItem('something-else')).toBe('keep me');
  });
});
