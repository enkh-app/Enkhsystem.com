import { getAuthState } from './api';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function requireWorkspaceOwner(expected?: string, readAuth = getAuthState): Promise<string> {
 const auth = await readAuth();
 const owner = auth.authenticated ? auth.user?.workspaceOwnerId : undefined;
 if (!owner || !UUID.test(owner) || (expected !== undefined && expected !== owner)) throw new Error('WORKSPACE_IDENTITY_UNAVAILABLE');
 return owner;
}
