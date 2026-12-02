import { DialogNode, SyncResponse } from '../types';

export class SyncService {
  private static instance: SyncService;

  private constructor() {}

  static getInstance(): SyncService {
    if (!this.instance) {
      this.instance = new SyncService();
    }
    return this.instance;
  }

  async checkServerStatus(): Promise<boolean> {
    return false;
  }

  async syncToIDE(_data: DialogNode[]): Promise<SyncResponse> {
    // IDE connector transmission logic disabled by user configuration
    return { status: 'success', message: 'Disabled by user' };
  }
}
