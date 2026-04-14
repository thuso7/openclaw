/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IUriHandler } from '../../../../platform/uri/common/uri.js';
import { URI } from '../../../../base/common/uri.js';
import { IAuthenticationService } from '../../../services/authentication/common/authentication.js';
import { VoidAuthProvider } from './voidAuthProvider.js';
import { ILogService } from '../../../../platform/log/common/log.js';

export class VoidUriHandler implements IUriHandler {
	readonly scheme = 'vscode';

	constructor(
		@IAuthenticationService private readonly authenticationService: IAuthenticationService,
		@ILogService private readonly logService: ILogService
	) { }

	async handleUri(uri: URI): Promise<void> {
		try {
			this.logService.info('Handling URI callback:', uri.toString());

			if (uri.path === '/void-auth-callback') {
				// This is our authentication callback
				const code = uri.query.get('code');
				const state = uri.query.get('state');
				const error = uri.query.get('error');

				if (error) {
					this.logService.error(`Authentication error: ${error}`);
					return;
				}

				if (code && state) {
					// Get the OpenVoid provider
					const provider = this.authenticationService.getProvider('openvoid') as VoidAuthProvider;

					// Handle the authentication callback
					await provider.handleAuthCallback(uri.toString(true));

					this.logService.info('OpenVoid authentication successful');
				} else {
					this.logService.error('Missing code or state in authentication callback');
				}
			}
		} catch (error) {
			this.logService.error('Failed to handle authentication callback', error);
		}
	}
}
