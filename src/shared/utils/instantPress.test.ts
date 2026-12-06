import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindInstantPress } from './instantPress';

function makeEventTarget(disabled = false): HTMLElement {
  return {
    disabled,
    hasAttribute: (name: string) => name === 'disabled' && disabled,
  } as unknown as HTMLElement;
}

describe('bindInstantPress', () => {
  let now = 1000;

  beforeEach(() => {
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('triggers on pointerup (not pointerdown) and deduplicates delayed iOS trailing click (>550ms)', () => {
    const action = vi.fn();
    const onTriggered = vi.fn();
    const target = makeEventTarget();
    const handlers = bindInstantPress(action, onTriggered);

    handlers.onPointerDown({
      pointerId: 1,
      pointerType: 'touch',
      button: 0,
      clientX: 100,
      clientY: 20,
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.PointerEvent<HTMLElement>);

    expect(action).not.toHaveBeenCalled();

    now += 40;
    handlers.onPointerUp({
      pointerId: 1,
      pointerType: 'touch',
      button: 0,
      clientX: 103,
      clientY: 22,
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.PointerEvent<HTMLElement>);

    expect(action).toHaveBeenCalledTimes(1);
    expect(onTriggered).toHaveBeenCalledTimes(1);

    // Simulate slow iOS trailing synthetic click 700ms later
    now += 700;
    handlers.onClick({
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.MouseEvent<HTMLElement>);

    expect(action).toHaveBeenCalledTimes(1);
  });

  it('ignores touch gestures that move beyond drag tolerance or get cancelled', () => {
    const action = vi.fn();
    const target = makeEventTarget();
    const handlers = bindInstantPress(action);

    handlers.onPointerDown({
      pointerId: 2,
      pointerType: 'touch',
      button: 0,
      clientX: 50,
      clientY: 50,
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.PointerEvent<HTMLElement>);

    handlers.onPointerUp({
      pointerId: 2,
      pointerType: 'touch',
      button: 0,
      clientX: 75,
      clientY: 50,
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.PointerEvent<HTMLElement>);

    expect(action).not.toHaveBeenCalled();

    handlers.onPointerDown({
      pointerId: 3,
      pointerType: 'touch',
      button: 0,
      clientX: 50,
      clientY: 50,
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.PointerEvent<HTMLElement>);
    handlers.onPointerCancel({
      pointerId: 3,
    } as unknown as React.PointerEvent<HTMLElement>);
    handlers.onPointerUp({
      pointerId: 3,
      pointerType: 'touch',
      button: 0,
      clientX: 50,
      clientY: 50,
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.PointerEvent<HTMLElement>);

    expect(action).not.toHaveBeenCalled();
  });

  it('supports pointer capture and 2-4px touch jitter without cancelling', () => {
    const action = vi.fn();
    const setPointerCapture = vi.fn();
    const releasePointerCapture = vi.fn();
    const hasPointerCapture = vi.fn(() => true);
    const target = {
      disabled: false,
      hasAttribute: () => false,
      setPointerCapture,
      releasePointerCapture,
      hasPointerCapture,
    } as unknown as HTMLElement;
    const handlers = bindInstantPress(action);

    handlers.onPointerDown({
      pointerId: 7,
      pointerType: 'touch',
      button: 0,
      clientX: 200,
      clientY: 20,
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.PointerEvent<HTMLElement>);

    expect(setPointerCapture).toHaveBeenCalledWith(7);

    handlers.onPointerUp({
      pointerId: 7,
      pointerType: 'touch',
      button: 0,
      clientX: 204,
      clientY: 23,
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.PointerEvent<HTMLElement>);

    expect(releasePointerCapture).toHaveBeenCalledWith(7);
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('allows rapid consecutive pointerup taps within 1000ms while still deduplicating trailing clicks', () => {
    const action = vi.fn();
    const target = makeEventTarget();
    const handlers = bindInstantPress(action);

    for (let i = 1; i <= 2; i++) {
      now += 250;
      handlers.onPointerDown({
        pointerId: i,
        pointerType: 'touch',
        button: 0,
        clientX: 120,
        clientY: 20,
        currentTarget: target,
        stopPropagation: vi.fn(),
      } as unknown as React.PointerEvent<HTMLElement>);
      now += 30;
      handlers.onPointerUp({
        pointerId: i,
        pointerType: 'touch',
        button: 0,
        clientX: 121,
        clientY: 21,
        currentTarget: target,
        stopPropagation: vi.fn(),
      } as unknown as React.PointerEvent<HTMLElement>);
    }

    expect(action).toHaveBeenCalledTimes(2);

    now += 100;
    handlers.onClick({
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.MouseEvent<HTMLElement>);

    expect(action).toHaveBeenCalledTimes(2);
  });

  it('still supports keyboard / programmatic click and respects disabled state', () => {
    const action = vi.fn();
    const target = makeEventTarget();
    const handlers = bindInstantPress(action);

    handlers.onClick({
      currentTarget: target,
      stopPropagation: vi.fn(),
    } as unknown as React.MouseEvent<HTMLElement>);
    expect(action).toHaveBeenCalledTimes(1);

    const disabledTarget = makeEventTarget(true);
    now += 1500;
    handlers.onClick({
      currentTarget: disabledTarget,
      stopPropagation: vi.fn(),
    } as unknown as React.MouseEvent<HTMLElement>);
    expect(action).toHaveBeenCalledTimes(1);
  });
});
