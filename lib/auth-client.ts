"use client";

import * as React from "react";

type AuthResult<T> = {
	data: T | null;
	error: { message: string } | null;
};

type SessionResult = AuthResult<{
	user: {
		name?: string | null;
		email?: string | null;
		image?: string | null;
		role?: string | null;
	};
	session?: unknown;
}>;

const AUTH_BASE = "/api/auth";
let pendingSession: Promise<SessionResult> | undefined;

async function parseResponse<T>(response: Response): Promise<AuthResult<T>> {
	let payload: unknown = null;
	try {
		payload = await response.json();
	} catch {
		payload = null;
	}

	if (!response.ok) {
		const message =
			typeof payload === "object" && payload && "message" in payload
				? String((payload as { message?: unknown }).message)
				: typeof payload === "object" && payload && "error" in payload
					? String((payload as { error?: unknown }).error)
					: `Request failed with status ${response.status}`;
		return { data: null, error: { message } };
	}

	return { data: payload as T, error: null };
}

async function postJson<T>(path: string, body?: unknown): Promise<AuthResult<T>> {
	const response = await fetch(`${AUTH_BASE}${path}`, {
		method: "POST",
		credentials: "include",
		headers: body ? { "Content-Type": "application/json" } : undefined,
		body: body ? JSON.stringify(body) : undefined,
	});

	if (response.ok) pendingSession = undefined;
	return parseResponse<T>(response);
}

function getSession(): Promise<SessionResult> {
	if (pendingSession) return pendingSession;
	const request = fetch(`${AUTH_BASE}/get-session`, {
		method: "GET",
		credentials: "include",
		cache: "no-store",
	}).then(parseResponse<SessionResult["data"]>).finally(() => {
		if (pendingSession === request) pendingSession = undefined;
	});
	pendingSession = request;
	return request;
}

function useSession() {
	const [data, setData] = React.useState<SessionResult["data"]>(null);
	const [error, setError] = React.useState<SessionResult["error"]>(null);
	const [isPending, setIsPending] = React.useState(true);

	React.useEffect(() => {
		let active = true;

		const load = async () => {
			const result = await getSession().catch(() => ({
				data: null,
				error: { message: "Unable to check your session." },
			}));
			if (!active) return;
			setData(result.data);
			setError(result.error);
			setIsPending(false);
		};

		void load();

		return () => {
			active = false;
		};
	}, []);

	return { data, error, isPending };
}

const signIn = {
	async email({ email, password }: { email: string; password: string }) {
		return postJson<{ twoFactorRedirect?: boolean }>("/sign-in/email", { email, password });
	},
	async social({
		provider,
		callbackURL,
	}: {
		provider: string;
		callbackURL?: string;
	}) {
		const result = await postJson<{ redirect: boolean; url?: string }>(
			"/sign-in/social",
			{ provider, callbackURL }
		);

		if (result.error) return result;

		if (result.data?.redirect && result.data.url) {
			window.location.assign(result.data.url);
		}

		return result;
	},
};

const signUp = {
	async email({
		name,
		email,
		password,
	}: {
		name: string;
		email: string;
		password: string;
	}) {
		return postJson<unknown>("/sign-up/email", { name, email, password });
	},
};

async function signOut() {
	const result = await postJson<unknown>("/sign-out");
	if (!result.error && typeof navigator !== "undefined") {
		navigator.serviceWorker?.controller?.postMessage("CONNECT_SIGNED_OUT");
		void navigator.clearAppBadge?.().catch(() => undefined);
	}
	return result;
}

const twoFactor = {
	enable: (password: string) =>
		postJson<{ method: "totp"; totpURI: string; backupCodes: string[] }>("/two-factor/enable", { password }),
	disable: (password: string) => postJson("/two-factor/disable", { password }),
	verify: (code: string, backup = false) =>
		postJson(backup ? "/two-factor/verify-backup-code" : "/two-factor/verify-totp", { code }),
};

/**
 * Browser-side auth client. Talks to the /api/auth/[...all] route on the same
 * origin, so no baseURL is needed.
 */
export const authClient = {
	getSession,
	signIn,
	signUp,
	signOut,
	twoFactor,
	useSession,
};

export { signIn, signUp, signOut, useSession };
