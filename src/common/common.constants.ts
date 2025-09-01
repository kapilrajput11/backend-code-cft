// src/common/common.constants.ts

export const JWT_AUTH = 'jwt';

export enum NodeType {
    WORKER = 'worker',
    MASTER = 'master',
    CLUSTER = 'cluster',  // agar cluster mode use karna hai
    API = 'API',          // <- ye line add karo
}
