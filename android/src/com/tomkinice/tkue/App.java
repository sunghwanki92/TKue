package com.tomkinice.tkue;
public final class App extends android.app.Application {
    @Override public void onCreate(){
        super.onCreate();
        Host.init(this);
    }
}
