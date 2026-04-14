/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AuthenticationProvider, AuthenticationProviderAuthenticationSessionsChangeEvent, AuthenticationSession, EventEmitter } from 'vscode';
import { IAuthenticationProvider, AuthenticationSessionsChangeEvent } from '../../../services/authentication/common/authentication.js';
import { Emitter, Event } from '../../../../base/common/event.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { ISecretStorageService } from '../../../../platform/secrets/common/secrets.js';
import { ILogService } from '../../../../platform/log/common/log.js';

export interface OpenVoidSession {
	accessToken: string;
	refreshToken?: string;
	user: {
		id: string;
		email: string;
		name?: string;
	};
}

export class VoidAuthProvider extends Disposable implements IAuthenticationProvider {
	readonly id = 'openvoid';
	readonly label = 'OpenVoid';
	readonly supportsMultipleAccounts = false;

	private readonly _onDidChangeSessions = this._register(new Emitter<AuthenticationSessionsChangeEvent>());
	readonly onDidChangeSessions = this._onDidChangeSessions.event;

	constructor(
		@IOpenerService private readonly openerService: IOpenerService,
		@ISecretStorageService private readonly secretStorageService: ISecretStorageService,
		@ILogService private readonly logService: ILogService
	) {
		super();
	}

	async getSessions(scopes: string[] | undefined, options: { account?: { label: string; id: string } }): Promise<readonly AuthenticationSession[]> {
		try {
			const storedSession = await this.secretStorageService.get('void.auth.session');
			if (storedSession) {
				const session: OpenVoidSession = JSON.parse(storedSession);
				return [{
					id: session.user.id,
					accessToken: session.accessToken,
					account: {
						id: session.user.id,
						label: session.user.email
					},
					scopes: scopes || []
				}];
			}
		} catch (error) {
			this.logService.error('Failed to retrieve OpenVoid session', error);
		}
		return [];
	}

	async createSession(scopes: string[], options: { account?: { label: string; id: string } }): Promise<AuthenticationSession> {
		// Generate a unique state parameter for security
		const state = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);

		// Store the state parameter to verify the callback
		await this.secretStorageService.set('void.auth.state', state);

		// This method will be called when the website redirects back with auth data
		// The actual redirect to website happens from the onboarding buttons
		return new Promise((resolve, reject) => {
			// Store the resolve/reject functions for the callback handler
			(this as any)._authPromise = { resolve, reject };

			// Set a timeout
			const timeout = setTimeout(() => {
				reject(new Error('Authentication timed out'));
				(this as any)._authPromise = null;
			}, 300000); // 5 minutes timeout

			// Clean up timeout if promise is resolved/rejected elsewhere
			const originalResolve = resolve;
			const originalReject = reject;

			resolve = (value: AuthenticationSession) => {
				clearTimeout(timeout);
				(this as any)._authPromise = null;
				originalResolve(value);
			};

			reject = (reason: any) => {
				clearTimeout(timeout);
				(this as any)._authPromise = null;
				originalReject(reason);
			};
		});
	}

	// Method to initiate redirect to website
	async redirectToWebsite(authType: 'signin' | 'signup'): Promise<void> {
		// Generate a unique state parameter for security
		const state = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);

		// Store the state parameter to verify the callback
		await this.secretStorageService.set('void.auth.state', state);

		// Website URLs - replace with your actual website URLs
		const baseUrl = 'https://your-website.com'; // Replace with your website URL
		const redirectUri = encodeURIComponent('vscode://void-auth-callback');

		const authUrl = authType === 'signin'
			? `${baseUrl}/signin?redirect_uri=${redirectUri}&state=${state}`
			: `${baseUrl}/signup?redirect_uri=${redirectUri}&state=${state}`;

		// Open browser for authentication
		await this.openerService.open(authUrl);
	}

	async removeSession(sessionId: string): Promise<void> {
		try {
			await this.secretStorageService.delete('void.auth.session');
			await this.secretStorageService.delete('void.auth.state');

			this._onDidChangeSessions.fire({
				removed: [{
					id: sessionId,
					accessToken: '',
					account: { id: '', label: '' },
					scopes: []
				}]
			});
		} catch (error) {
			this.logService.error('Failed to remove OpenVoid session', error);
		}
	}

	// Method to handle the authentication callback from website
	async handleAuthCallback(url: string): Promise<AuthenticationSession> {
		try {
			const urlObj = new URL(url);
			const accessToken = urlObj.searchParams.get('access_token');
			const refreshToken = urlObj.searchParams.get('refresh_token');
			const userId = urlObj.searchParams.get('user_id');
			const userEmail = urlObj.searchParams.get('user_email');
			const userName = urlObj.searchParams.get('user_name');
			const state = urlObj.searchParams.get('state');
			const error = urlObj.searchParams.get('error');
			const storedState = await this.secretStorageService.get('void.auth.state');

			if (error) {
				throw new Error(`Authentication error: ${error}`);
			}

			if (!state || state !== storedState) {
				throw new Error('Invalid state parameter');
			}

			if (accessToken && userId && userEmail) {
				// Create session from website callback data
				const sessionData = {
					accessToken,
					refreshToken,
					user: {
						id: userId,
						email: userEmail,
						name: userName || userEmail
					}
				};

				// Store the session
				await this.secretStorageService.set('void.auth.session', JSON.stringify(sessionData));

				// Clean up the state
				await this.secretStorageService.delete('void.auth.state');

				const session: AuthenticationSession = {
					id: userId,
					accessToken,
					account: {
						id: userId,
						label: userEmail
					},
					scopes: []
				};

				this._onDidChangeSessions.fire({
					added: [session]
				});

				// Resolve the stored promise if it exists
				const authPromise = (this as any)._authPromise;
				if (authPromise) {
					authPromise.resolve(session);
				}

				return session;
			} else {
				throw new Error('Missing required authentication data from website');
			}
		} catch (error) {
			this.logService.error('Failed to handle auth callback', error);

			// Reject the stored promise if it exists
			const authPromise = (this as any)._authPromise;
			if (authPromise) {
				authPromise.reject(error);
			}

			throw error;
		}
	}
}
