#include "frame-trace.h"
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

static bool check(bool value,const char* message) {
    if(!value) std::cerr << "FAIL: " << message << '\n';
    return value;
}
static std::vector<std::string> lines(const char* path) {
    std::ifstream in(path);std::vector<std::string> out;std::string line;
    while(std::getline(in,line)) out.push_back(line);
    return out;
}
int main(int argc,char** argv) {
    if(argc!=2) return 2;
    FrameTrace trace;
    FrameSample s; s.endNs=100; s.inputNs=1;s.loadNs=2;s.sessionNs=3;s.acquireNs=4;s.prepareNs=5;s.submitNs=6;s.scene=7;s.width=8;s.height=9;s.pending=10;
    trace.push(s);s.endNs=145;trace.push(s);trace.resetInterval();s.endNs=200;trace.push(s);
    if(!check(trace.write(argv[1]),"write") ||
       !check(!trace.write(argv[1],true),"preserve existing capture")) return 1;
    auto out=lines(argv[1]);
    if(!check(out.size()==4,"row count") ||
       !check(out[0]=="end_ns,frame_ns,input_ns,load_ns,session_ns,acquire_ns,prepare_ns,submit_ns,scene,width,height,pending","header") ||
       !check(out[1]=="100,0,1,2,3,4,5,6,7,8,9,10","first row") ||
       !check(out[2]=="145,45,1,2,3,4,5,6,7,8,9,10","interval") ||
       !check(out[3]=="200,0,1,2,3,4,5,6,7,8,9,10","reset")) return 1;
    FrameTrace wrap;
    for(uint64_t i=1;i<=16386;++i) { FrameSample v;v.endNs=i*10;wrap.push(v); }
    if(!check(wrap.write(argv[1]),"wrap write")) return 1;
    out=lines(argv[1]);
    if(!check(out.size()==16385,"capacity") ||
       !check(out[1]=="30,10,0,0,0,0,0,0,0,0,0,0","oldest retained") ||
       !check(out.back()=="163860,10,0,0,0,0,0,0,0,0,0,0","newest retained") ||
       !check(!wrap.write(nullptr),"null path")) return 1;
    std::cout << "frame trace checks passed\n";
    return 0;
}
