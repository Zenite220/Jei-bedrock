package midumpl;
import net.neoforged.fml.loading.targets.NeoForgeServerLaunchHandler;
public class Launch extends NeoForgeServerLaunchHandler {
  @Override public String name(){ return "midump"; }
  @Override public boolean isData(){ return true; }
  @Override protected void runService(String[] a, ModuleLayer l) throws Throwable { Class.forName(l.findModule("midump").orElseThrow(),"midump.Main").getMethod("main",String[].class).invoke(null,(Object)a); }
}
