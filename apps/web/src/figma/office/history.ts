import { useCallback, useRef, useState } from "react";

/** Undo and redo for an editor's state. Changes with the same tag in a row count as one step. */
export function useHistory<T>(initial: () => T, limit = 100) {
  const [value, setValue] = useState(initial);
  const now = useRef(value);
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const lastTag = useRef("");
  const [depth, setDepth] = useState({ undo: 0, redo: 0 });
  const show = (v: T) => {
    now.current = v;
    setValue(v);
    setDepth({ undo: past.current.length, redo: future.current.length });
    return v;
  };
  const set = useCallback((v: T, tag = "") => {
    if (!tag || tag !== lastTag.current) past.current = [...past.current.slice(1 - limit), now.current];
    lastTag.current = tag;
    future.current = [];
    return show(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const undo = () => {
    const v = past.current.pop();
    if (v === undefined) return null;
    future.current.push(now.current);
    lastTag.current = "";
    return show(v);
  };
  const redo = () => {
    const v = future.current.pop();
    if (v === undefined) return null;
    past.current.push(now.current);
    lastTag.current = "";
    return show(v);
  };
  return {
    value,
    set,
    undo,
    redo,
    canUndo: depth.undo > 0,
    canRedo: depth.redo > 0,
    seal: () => (lastTag.current = ""),
  };
}
