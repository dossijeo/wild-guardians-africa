#pragma once
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <memory>

struct FrameSample {
    uint64_t endNs=0, inputNs=0, loadNs=0, sessionNs=0, acquireNs=0, prepareNs=0, submitNs=0;
    unsigned scene=0,width=0,height=0,pending=0;
};

class FrameTrace {
    struct Row { FrameSample sample; uint64_t frameNs=0; };
    static constexpr std::size_t capacity=16384;
    std::unique_ptr<Row[]> rows=std::make_unique<Row[]>(capacity);
    std::size_t next=0, count=0;
    uint64_t previous=0;
    bool hasPrevious=false;
public:
    void push(const FrameSample& s) noexcept {
        rows[next]={s, hasPrevious && s.endNs>=previous ? s.endNs-previous : 0};
        previous=s.endNs; hasPrevious=true;
        next=(next+1)%capacity;
        if(count<capacity) ++count;
    }
    void resetInterval() noexcept { hasPrevious=false; }
    bool write(const char* path, bool exclusive=false) const {
        if(!path || !*path) return false;
#ifdef _WIN32
        std::FILE* f=_wfopen(std::filesystem::u8path(path).c_str(),exclusive ? L"wbx" : L"wb");
#else
        std::FILE* f=std::fopen(path,exclusive ? "wbx" : "wb");
#endif
        if(!f) return false;
        bool ok=std::fputs("end_ns,frame_ns,input_ns,load_ns,session_ns,acquire_ns,prepare_ns,submit_ns,scene,width,height,pending\n",f)>=0;
        for(std::size_t i=0;ok && i<count;++i) {
            const Row& r=rows[(next+capacity-count+i)%capacity];
            const FrameSample& s=r.sample;
            ok=std::fprintf(f,"%llu,%llu,%llu,%llu,%llu,%llu,%llu,%llu,%u,%u,%u,%u\n",
                static_cast<unsigned long long>(s.endNs),static_cast<unsigned long long>(r.frameNs),
                static_cast<unsigned long long>(s.inputNs),static_cast<unsigned long long>(s.loadNs),
                static_cast<unsigned long long>(s.sessionNs),static_cast<unsigned long long>(s.acquireNs),
                static_cast<unsigned long long>(s.prepareNs),static_cast<unsigned long long>(s.submitNs),
                s.scene,s.width,s.height,s.pending)>=0;
        }
        if(std::fclose(f)!=0) ok=false;
        return ok;
    }
};
