// Loaded into every offline test worker and CLI subprocess.
import net from 'node:net';
import tls from 'node:tls';
import { syncBuiltinESMExports } from 'node:module';

function blocked() { throw new Error('Network disabled in offline tests'); }
net.Socket.prototype.connect = blocked;
tls.connect = blocked;
globalThis.fetch = blocked;
syncBuiltinESMExports();
