# Credits and licenses

[Fabric Simulator](README.md) is an independent project by **AiDeNier**. The [MIT license](LICENSE) covers the project's own code, illustrations and original work. Third-party materials retain the terms below.

## Body Curves

### Muscles and skeleton

[human-muscle-rig 1.2.0](https://github.com/robin38n/human-muscle-rig) by Robin Neubauer, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted from [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html): "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International". The meshes were recoloured and repacked here. No endorsement is implied.

The joint solver in `src/body/rig.js` is adapted from that project's viewer code:

```text
MIT License

Copyright (c) 2026 Robin Neubauer

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Skin

The [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh, shape targets and skin textures are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) or marked public domain. They were blended, fitted to the skeleton and repainted here.

`vendor/body3d.js` bundles Three.js r188 and its loaders, including the meshoptimizer decoder, under the MIT license below.

## Mannequin

[SiroinoSotai v1.0 by Siroino Works](https://booth.pm/ja/items/8268676) is provided under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). The simulator uses adapted geometry and a rig based on the PC version. The adjustments include fit, surface smoothing, contact sampling and motion weights. No endorsement by Siroino Works is implied.

素体は Siroino Works の「しろいの素体 v1.0」PC 版を試着用に加工したものです。素体の原データには CC0 1.0 が適用されます。ロゴ、VRChat SDK、lilToon は同梱していません。

## Software

The viewer bundles a local build of Three.js r188 and OrbitControls. The original license is also preserved in [vendor/THREE-LICENSE](vendor/THREE-LICENSE). The fitting process uses evolved-bra. Secondary motion uses NatuPy 0.1.0 with the coefficients for the two simulated support states.

### [Three.js](https://github.com/mrdoob/three.js)

```text
MIT License

Copyright 2010-2026 Three.js Authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### [evolved-bra](https://github.com/Yu-muimi/evolved-bra/tree/56310605964caa16e2a949674e8b9e4e9b27cd6d)

```text
MIT License

Copyright (c) 2026 Yu-muimi

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### [NatuPy 0.1.0](https://github.com/mino-minomushi/NatuPy/tree/dfc65a6cee27d32ca167632c95808764f6039b1a)

```text
Browser adaptation, 984.55 mL coefficient files and solver.
MIT License

Copyright (c) 2026 るー (@ru__ru__ru__ru)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
