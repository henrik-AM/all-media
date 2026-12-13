export function laden(client: any, ich: string): Promise<string[]>;
export function setzen(client: any, ich: string, id: string, an: boolean): Promise<void>;
export function vomBeitrag(client: any, ich: string, beitragId: string, an?: boolean): Promise<boolean>;
