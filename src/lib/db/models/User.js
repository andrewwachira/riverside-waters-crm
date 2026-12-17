import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
    {
        name:{type:String, required:true},
        email:{type:String, required:true, unique: true},
        password: {type:String, required:true},
        // Stored as "254XXXXXXXXX" (the SMS gateway's format); see src/lib/utils/phone.js
        phoneNumber : {type:String, required:true, unique:true, match:[/^254[17]\d{8}$/, "Phone number must be in 254XXXXXXXXX format"]},
        isSuperAdmin:{type:Boolean,default:false},
        isSubAdmin:{type:Boolean,default:false}, 
        isAuthenticated:{type:Boolean,default:false},
        image:{type:String},
        bio:{type:String},
        // Password reset: only a SHA-256 hash of the emailed token is stored
        resetTokenHash:{type:String},
        resetTokenExpires:{type:Date},
        // Sessions that began before this are ended (see the jwt callback in src/auth)
        passwordChangedAt:{type:Date},
    },
    {
        timestamps:true
    }
) 

const User = mongoose.models?.User || mongoose.model("User",userSchema);
export default User;