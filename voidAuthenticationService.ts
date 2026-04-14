/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { IAuthenticationService } from '../../../services/authentication/common/authentication.js';
import { VoidAuthProvider } from './voidAuthProvider.js';
import { VoidUriHandler } from './voidUriHandler.js';
import { IWorkbenchContribution } from '../../../common/contributions.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IUriService } from '../../../../platform/uri/common/uri.js';

export class VoidAuthenticationContribution implements IWorkbenchContribution {
	constructor(
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IAuthenticationService private readonly authenticationService: IAuthenticationService,
		@IUriService private readonly uriService: IUriService
	) {
		this.registerAuthenticationProvider();
		this.registerUriHandler();
	}

	private registerAuthenticationProvider(): void {
		const provider = this.instantiationService.createInstance(VoidAuthProvider);
		this.authenticationService.registerAuthenticationProvider('openvoid', provider);
	}

	private registerUriHandler(): void {
		const uriHandler = this.instantiationService.createInstance(VoidUriHandler);
		this.uriService.registerUriHandler(uriHandler);
	}
}

registerSingleton(VoidAuthProvider, InstantiationType.Delayed);
registerSingleton(VoidUriHandler, InstantiationType.Delayed);
