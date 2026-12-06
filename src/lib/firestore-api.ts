import { auth } from "../firebase";

type Reference = {
  __kind: "collection" | "document" | "query";
  path: string;
  constraints?: QueryConstraint[];
};

type QueryConstraint =
  | { type: "orderBy"; field: string; direction: "asc" | "desc" }
  | { type: "limit"; value: number }
  | { type: "where"; field: string; operator: string; value: unknown }
  | { type: "startAfter"; id: string };

type SnapshotDocument = {
  id: string;
  data: () => Record<string, unknown>;
};

function joinPath(parts: unknown[]): string {
  return parts
    .filter((part): part is string => typeof part === "string" && part.length > 0)
    .flatMap((part) => part.split("/"))
    .filter(Boolean)
    .join("/");
}

function asSnapshotDocument(value: Record<string, unknown>): SnapshotDocument {
  const data = { ...value };
  return {
    id: String(data.id ?? ""),
    data: () => ({ ...data }),
  };
}

function makeCollectionSnapshot(items: Record<string, unknown>[]) {
  const docs = items.map(asSnapshotDocument);
  return {
    docs,
    size: docs.length,
    empty: docs.length === 0,
    forEach: (callback: (document: SnapshotDocument) => void) => docs.forEach(callback),
  };
}

function makeDocumentSnapshot(item: Record<string, unknown> | null, id: string) {
  const data = item ? { ...item } : null;
  return {
    id,
    exists: () => data !== null,
    data: () => data ? { ...data } : undefined,
  };
}

async function callApi<T>(
  payload: Record<string, unknown>,
  allowAnonymous = false,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const currentUser = auth.currentUser;
  if (currentUser) {
    const token = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  } else if (!allowAnonymous) {
    throw new Error("AUTH_REQUIRED");
  }

  const response = await fetch("/api/data", {
    method: "POST",
    headers,
    credentials: "same-origin",
    cache: "no-store",
    body: JSON.stringify(payload),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof result.error === "string" ? result.error : "Não foi possível concluir a operação.";
    const error = new Error(message);
    Object.assign(error, { status: response.status, code: result.code });
    throw error;
  }
  return result as T;
}

function describeQuery(reference: Reference) {
  const constraints = reference.constraints ?? [];
  return {
    path: reference.path,
    orderBy: constraints.find((item) => item.type === "orderBy"),
    limit: constraints.find((item) => item.type === "limit"),
    where: constraints.filter((item) => item.type === "where"),
    startAfter: constraints.find((item) => item.type === "startAfter"),
  };
}

async function readReference(reference: Reference) {
  if (reference.__kind === "document") {
    const result = await callApi<{ item: Record<string, unknown> | null }>({
      operation: "get",
      path: reference.path,
    }, true);
    return makeDocumentSnapshot(result.item, reference.path.split("/").pop() ?? "");
  }

  const result = await callApi<{ items: Record<string, unknown>[] }>({
    operation: "list",
    ...describeQuery(reference),
  }, true);
  return makeCollectionSnapshot(result.items ?? []);
}

export function collection(_database: unknown, ...segments: string[]): Reference {
  return { __kind: "collection", path: joinPath(segments) };
}

export function doc(_database: unknown, ...segments: string[]): Reference {
  return { __kind: "document", path: joinPath(segments) };
}

export function query(reference: Reference, ...constraints: QueryConstraint[]): Reference {
  return {
    __kind: "query",
    path: reference.path,
    constraints: [...(reference.constraints ?? []), ...constraints],
  };
}

export function orderBy(field: string, direction: "asc" | "desc" = "asc"): QueryConstraint {
  return { type: "orderBy", field, direction };
}

export function limit(value: number): QueryConstraint {
  return { type: "limit", value };
}

export function where(field: string, operator: string, value: unknown): QueryConstraint {
  return { type: "where", field, operator, value };
}

export function startAfter(document: { id?: string } | string): QueryConstraint {
  return {
    type: "startAfter",
    id: typeof document === "string" ? document : String(document?.id ?? ""),
  };
}

export function serverTimestamp(): number {
  return Date.now();
}

export async function getDocs(reference: Reference) {
  return readReference(reference);
}

export async function getDoc(reference: Reference) {
  return readReference({ ...reference, __kind: "document" });
}

export async function getDocFromServer(reference: Reference) {
  return getDoc(reference);
}

export async function addDoc(reference: Reference, data: Record<string, unknown>) {
  const result = await callApi<{ id: string }>({
    operation: "create",
    path: reference.path,
    data,
  }, reference.path === "contacts");
  return { id: result.id };
}

export async function setDoc(
  reference: Reference,
  data: Record<string, unknown>,
  options?: { merge?: boolean },
) {
  return callApi<{ ok: boolean }>({
    operation: "set",
    path: reference.path,
    data,
    merge: Boolean(options?.merge),
  });
}

export async function deleteDoc(reference: Reference) {
  return callApi<{ ok: boolean }>({
    operation: "delete",
    path: reference.path,
  });
}

export function onSnapshot(
  reference: Reference,
  onNext: (snapshot: any) => void,
  onError?: (error: unknown) => void,
) {
  let stopped = false;
  let running = false;

  const refresh = async () => {
    if (stopped || running || (typeof document !== "undefined" && document.visibilityState === "hidden")) return;
    running = true;
    try {
      const snapshot = await readReference(reference);
      if (!stopped) onNext(snapshot);
    } catch (error) {
      if (!stopped) onError?.(error);
    } finally {
      running = false;
    }
  };

  void refresh();
  const timer = window.setInterval(() => void refresh(), 15000);
  window.addEventListener("focus", refresh);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    window.removeEventListener("focus", refresh);
  };
}
