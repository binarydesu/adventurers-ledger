// Stands in for `node:zlib` and `node:crypto` when the data build of the server runs in the browser. The build
// compresses its answers and names them with a hash for HTTP. Nobody reads either of them here.
// createHash also names homebrew pictures. The static edition loads no homebrew yet, and must not without a real hash.
export default {
	gzipSync: () => new Uint8Array(),
	createHash: () => ({
		update () {
			return this;
		},
		digest: () => "",
	}),
};
