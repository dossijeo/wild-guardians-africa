// Host build tool. D3D12 keeps SDL3's exact register spaces and input signatures.
#include <d3dcompiler.h>
#include <cstdio>
#include <fstream>
#include <filesystem>
#include <string>

int main(int argc, char **argv) {
    if (argc != 5) return 2;
    ID3DBlob *code = nullptr, *diagnostic = nullptr;
    auto input = std::filesystem::u8path(argv[1]);
    HRESULT hr = D3DCompileFromFile(input.c_str(), nullptr, nullptr, argv[2], argv[3],
                                    D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &code, &diagnostic);
    if (diagnostic) {
        if (FAILED(hr)) std::fwrite(diagnostic->GetBufferPointer(), 1, diagnostic->GetBufferSize(), stderr);
        diagnostic->Release();
    }
    if (FAILED(hr)) {
        if (code) code->Release();
        std::fprintf(stderr, "HLSL %s/%s: HRESULT %08lx\n", argv[1], argv[2], (unsigned long)hr);
        return 1;
    }
    std::ofstream out(std::filesystem::u8path(argv[4]), std::ios::binary);
    out.write(static_cast<const char *>(code->GetBufferPointer()), code->GetBufferSize());
    out.close();
    code->Release();
    return out ? 0 : 1;
}
