import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideTransport } from './conversation/transport';

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), provideTransport()],
};
