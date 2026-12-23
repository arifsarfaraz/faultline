//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import { pretendToBeABrowser } from './browser';

// A page with all its calculations takes about a second in jsdom, and the
// library stops waiting after one.
configure({ asyncUtilTimeout: 5_000 });

// jsdom has no canvas. The coastline is checked where it is made.
vi.mock('../chart/paint', () => ({ paintChart: vi.fn() }));

beforeEach(() => pretendToBeABrowser());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
