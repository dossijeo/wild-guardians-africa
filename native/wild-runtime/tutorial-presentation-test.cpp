#include "tutorial-presentation.h"
#include <iostream>
#include <optional>
#include <string>
static bool check(bool ok,const char* label){if(!ok)std::cerr<<"FAIL "<<label<<'\n';return ok;}
#define CHECK(x) do { if(!check(!!(x),#x)) return 1; } while(false)
int main(){
 TutorialPresentation p;TutorialView a{"ES_04","base","es","Contrata",true};
 p.apply(a);CHECK(p.view()->text=="Contrata");CHECK(p.beginVoice(false)==0);CHECK(p.view()->text=="Contrata");
 auto g=p.beginVoice(true);CHECK(g!=0);p.apply(a);CHECK(p.beginVoice(true)==0);
 CHECK(p.voiceEnded(g));CHECK(!p.voiceEnded(g));auto d=p.dismiss(true);CHECK(d&&d->id=="ES_04");CHECK(!p.dismiss(true));
 auto b=a;b.id="ES_05";b.text="Trabajadores";p.apply(b);CHECK(!p.voiceEnded(g));CHECK(!p.dismiss(false));
 auto g2=p.beginVoice(true);CHECK(g2!=0&&g2!=g);CHECK(!p.resolved(d->ticket+1));CHECK(p.waiting());CHECK(p.resolved(d->ticket));
 CHECK(p.view()->id=="ES_05");auto rejected=p.dismiss(false);CHECK(rejected);CHECK(p.resolved(rejected->ticket));CHECK(p.view()->id=="ES_05");CHECK(p.dismiss(false));
 TutorialPresentation q;q.apply(a);auto first=q.beginVoice(true);a.variant="alt";q.apply(a);CHECK(!q.voiceEnded(first));auto second=q.beginVoice(true);CHECK(second&&second!=first);a.language="en";a.text="Hire";q.apply(a);CHECK(!q.voiceEnded(second));CHECK(q.beginVoice(true)!=0);q.apply(std::nullopt);CHECK(!q.dismiss(false));
 std::cout<<"tutorial presentation checks passed\n";return 0;
}
